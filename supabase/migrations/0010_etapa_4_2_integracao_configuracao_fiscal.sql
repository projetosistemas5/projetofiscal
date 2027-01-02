-- Migration 0010 - NAO APLICADA a nenhum projeto Supabase real nesta etapa (Etapa 4.2,
-- restricao explicita: "nao aplique a migration no Supabase ainda"). Testada localmente,
-- inclusive em PostgreSQL real isolado, aplicando as migrations 0001-0009 em sequencia antes
-- desta.
--
-- Contrapartida de banco da API de integracao /v1 para sessoes de configuracao fiscal
-- (Etapa 4.2 - runtime operacional). Complementa, sem reescrever, as migrations ja aplicadas
-- no Supabase real (0001-0009):
--
-- 1) sistemas_comerciais.permissoes (migration 0008) so aceitava as 8 operacoes fiscais
--    originais - as duas novas operacoes desta etapa (solicitar_configuracao_fiscal,
--    gerenciar_sessao_configuracao_fiscal) precisam ser adicionadas a essa lista para
--    poderem ser concedidas a um sistema comercial. A constraint original NAO recebeu nome
--    explicito na 0008 (Postgres gerou um nome automatico) - por isso o nome real e
--    localizado dinamicamente em pg_constraint (nunca um nome adivinhado/hardcoded), e a
--    migration aborta (RAISE EXCEPTION) se encontrar zero OU mais de uma constraint
--    candidata, em vez de seguir adiante com uma suposicao.
--
-- 2) idempotencia_sessoes_configuracao_fiscal - nova tabela para a estrategia de
--    Idempotency-Key obrigatoria de POST .../sessoes (revisao do plano desta etapa): guarda
--    a RESPOSTA ORIGINAL inteira (incluindo o link, que nunca pode ser reconstruido depois -
--    so o hash do token e persistido em sessoes_configuracao_fiscal) cifrada em envelope
--    (mesma KEK/AAD ja usada por certificados.ts/csc.ts - nenhuma criptografia nova). Retencao
--    de 24h; nenhum job de limpeza automatica nesta etapa (ver comentario na propria tabela).
--
-- 3) trg_sessoes_configuracao_fiscal_define_email_destino (migration 0009) - CONFIRMADO por
--    leitura direta da 0009: este e o nome real da FUNCAO associada ao TRIGGER
--    trg_sessoes_configuracao_fiscal_email_destino em sessoes_configuracao_fiscal. Redefinida
--    aqui (CREATE OR REPLACE FUNCTION, mesmo nome, mesma assinatura) SOMENTE para acrescentar
--    USING ERRCODE = 'MF001' a excecao ja existente - nenhuma outra linha de logica mudada.
--    Isso permite a aplicacao (sessoesConfiguracaoFiscal.ts) distinguir esta excecao especifica
--    pelo CODIGO (erro.code === 'MF001'), em vez de casar o TEXTO da mensagem (fragil).
--
-- NENHUMA tabela/coluna/trigger/policy ja aplicada (0001-0009) e alterada ou removida aqui -
-- so uma CHECK e ampliada (preservando as 8 permissoes anteriores), uma funcao e redefinida
-- com comportamento identico (so ganha um ERRCODE) e uma tabela nova e adicionada.
--
-- FORA DO ESCOPO DESTA ETAPA: nenhuma rotina de expurgo periodico da tabela de idempotencia
-- (documentado como pendencia explicita, nao uma omissao - ver comentario na propria tabela).

BEGIN;

-- =========================================================================
-- 1) sistemas_comerciais.permissoes - amplia a CHECK (migration 0008) para as
--    duas novas operacoes desta etapa, preservando as 8 existentes.
-- =========================================================================

DO $$
DECLARE
  v_count integer;
  v_nome text;
BEGIN
  SELECT count(*), max(con.conname) INTO v_count, v_nome
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  WHERE rel.relnamespace = 'public'::regnamespace
    AND rel.relname = 'sistemas_comerciais'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) LIKE '%permissoes <@%';

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Nenhuma constraint CHECK de public.sistemas_comerciais.permissoes encontrada - abortando migration por seguranca (nao presumir nome nem ausencia).';
  ELSIF v_count > 1 THEN
    RAISE EXCEPTION 'Mais de uma constraint candidata (%) encontrada para public.sistemas_comerciais.permissoes - abortando migration por seguranca (ambiguidade nao resolvida automaticamente).', v_count;
  END IF;

  EXECUTE format('ALTER TABLE public.sistemas_comerciais DROP CONSTRAINT %I', v_nome);
END $$;

ALTER TABLE public.sistemas_comerciais
  ADD CONSTRAINT sistemas_comerciais_permissoes_check CHECK (
    permissoes <@ ARRAY[
      -- As 8 permissoes originais (migration 0008) - preservadas sem alteracao.
      'consultar_estabelecimentos_autorizados',
      'consultar_configuracoes_fiscais',
      'emitir_nfce',
      'consultar_situacao_emissao',
      'consultar_documentos_fiscais',
      'consultar_xml',
      'solicitar_cancelamento',
      'consultar_eventos_fiscais',
      -- As 2 novas (Etapa 4.2).
      'solicitar_configuracao_fiscal',
      'gerenciar_sessao_configuracao_fiscal'
    ]::text[]
  );

-- =========================================================================
-- 2) idempotencia_sessoes_configuracao_fiscal
-- =========================================================================

CREATE TABLE public.idempotencia_sessoes_configuracao_fiscal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sistema_comercial_id uuid NOT NULL REFERENCES sistemas_comerciais(id),
  -- Formato aceito (documentado tambem na aplicacao, sessoesConfiguracaoFiscal.ts):
  -- 1-255 caracteres entre letras, digitos, '_', '.', ':' ou '-'. Comparacao/armazenamento
  -- sempre EXATOS - nunca normalizado (sem trim, sem dobra de caixa).
  chave_idempotencia text NOT NULL CHECK (chave_idempotencia ~ '^[A-Za-z0-9_.:-]{1,255}$'),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  -- sha256(JSON de {estabelecimentoId, ambiente resolvido no servidor}) - detecta reuso da
  -- mesma chave com conteudo logico diferente (nunca reaproveita o resultado de outra
  -- solicitacao so porque a chave bate).
  hash_conteudo text NOT NULL,
  sessao_id uuid NOT NULL REFERENCES sessoes_configuracao_fiscal(id),
  status_http integer NOT NULL,
  -- Resposta original INTEIRA (inclusive o link) cifrada em envelope (DEK+KEK, mesmo padrao
  -- de certificados.ts/csc.ts) - nunca em texto puro. AAD vincula o envelope a este
  -- sistema_comercial_id + chave_idempotencia + sessao_id especificos (ver
  -- sessoesConfiguracaoFiscal.ts, contextoAadIdempotencia).
  resposta_envelope jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  -- Retencao de 24h (decisao aprovada) - uma chave reutilizada DEPOIS da expiracao e tratada
  -- como uma solicitacao nova (o registro expirado e apagado pela propria aplicacao, de forma
  -- lazy, no momento da reutilizacao legitima - nunca um registro ainda DENTRO da janela).
  expira_em timestamptz NOT NULL,
  CONSTRAINT idempotencia_sessoes_chave_unica UNIQUE (sistema_comercial_id, chave_idempotencia),
  CONSTRAINT idempotencia_sessoes_expiracao_valida CHECK (
    expira_em > criado_em AND expira_em <= criado_em + interval '24 hours'
  )
);

-- Indice de uso FUTURO: uma rotina periodica de expurgo (nao implementada nesta etapa -
-- pendencia documentada, nao omissao) faria "DELETE ... WHERE expira_em <= now()" varrendo a
-- tabela INTEIRA por data de expiracao; o expurgo "lazy" por chave especifica (dentro da
-- aplicacao, ao reutilizar uma chave) usa o indice do proprio UNIQUE acima, nao este.
CREATE INDEX idx_idempotencia_sessoes_expira_em
  ON public.idempotencia_sessoes_configuracao_fiscal (expira_em);

-- RLS - mesmo criterio ja usado em todas as tabelas sensiveis desta familia (0008/0009):
-- gestao de idempotencia/sessao e sempre operacao de backend, nunca tela de CRUD exposta a
-- `authenticated` diretamente. So service_role (que ignora RLS) acessa. Os GRANTs de base
-- (migration 0004, ALTER DEFAULT PRIVILEGES) ja dao a esta tabela NOVA, automaticamente, os
-- mesmos privilegios de toda tabela do schema (service_role: ALL; authenticated: SELECT/
-- INSERT/UPDATE/DELETE) - e RLS habilitado SEM nenhuma policy para authenticated/anon que
-- bloqueia esse acesso na pratica, exatamente como ja acontece hoje com api_keys,
-- autorizacoes_estabelecimento, sessoes_configuracao_fiscal etc. (verificado por teste
-- automatizado real-Postgres desta etapa - ver RELATORIO_ETAPA_4_2.md).
ALTER TABLE public.idempotencia_sessoes_configuracao_fiscal ENABLE ROW LEVEL SECURITY;
-- nenhuma policy para authenticated/anon.

-- =========================================================================
-- 3) Redefine (CREATE OR REPLACE - mesma funcao, mesmo nome, mesmo trigger ja
--    aplicado pela 0009) so para acrescentar um ERRCODE distinguivel.
-- =========================================================================

CREATE OR REPLACE FUNCTION public.trg_sessoes_configuracao_fiscal_define_email_destino()
RETURNS trigger AS $$
DECLARE
  v_email text;
BEGIN
  SELECT email INTO v_email FROM estabelecimentos WHERE id = NEW.estabelecimento_id;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento % nao possui e-mail cadastrado - nao e possivel criar sessao de configuracao fiscal.', NEW.estabelecimento_id
      USING ERRCODE = 'MF001';
  END IF;
  NEW.email_destino := v_email;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
