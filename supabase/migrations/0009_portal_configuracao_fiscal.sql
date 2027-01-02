-- Migration 0009 - NAO APLICADA a nenhum projeto Supabase real nesta etapa
-- (Etapa 1 do Portal de Configuracao Fiscal por Link Seguro: "nao aplicar
-- migrations no Supabase real"). Mesmo espirito das migrations 0006/0007/0008:
-- arquivo local apenas, criado para quando a aplicacao for autorizada.
--
-- REVISAO (4 ajustes pontuais pedidos apos revisao adicional do usuario,
-- antes de qualquer aplicacao em ambiente persistente - mesmo espirito da
-- revisao que a 0007 fez em si mesma, nunca aplicada, antes de ser
-- considerada definitiva): esta versao substitui a anterior deste MESMO
-- arquivo. Todos os 4 ajustes sao so modelagem/constraint, nada de
-- aplicacao:
--   1. email_destino NOT NULL sozinho nao garantia que o valor pertencesse
--      de fato ao estabelecimento, nem impedia uma insercao direta
--      informar um e-mail diferente do cadastrado. Avaliado trigger vs.
--      funcao controlada (com REVOKE de INSERT direto) - optado por
--      TRIGGER: mesmo padrao ja usado por trg_valida_cnpj_raiz (0001) para
--      uma validacao cruzada de tabela equivalente, e as 3 tabelas desta
--      migration ja sao service_role-only (nenhum acesso direto de
--      authenticated/anon existe ou e planejado) - introduzir uma funcao
--      gatekeeper com privilegios revogados do service_role quebraria o
--      padrao ja usado por TODAS as tabelas service_role-only do projeto
--      (api_keys, autorizacoes_estabelecimento etc., onde o service_role
--      sempre insere direto) sem necessidade concreta. O trigger BEFORE
--      INSERT agora SEMPRE recalcula email_destino a partir de
--      estabelecimentos.email no momento da insercao (ignora qualquer
--      valor informado) e rejeita a insercao se o estabelecimento nao
--      tiver e-mail - a garantia deixa de depender da disciplina do codigo
--      de aplicacao.
--   2. codigo_hash ganha CHECK de formato (64 caracteres hexadecimais
--      minusculos - digest de SHA-256/HMAC-SHA-256 em hex). NAO foi usado
--      `char(64)` (o tipo usado por payload_hash na 0001): `char(n)` no
--      Postgres faz blank-padding de valores MAIS CURTOS em vez de
--      rejeita-los (so erra se o valor for mais LONGO que n, descontadas
--      espacos finais) - um codigo de 6 digitos em texto puro seria
--      silenciosamente aceito, virando "123456" + 58 espacos, exatamente o
--      erro que esta garantia deveria impedir. Por isso o tipo continua
--      `text`, com um CHECK de regex (`^[0-9a-f]{64}$`) que rejeita
--      qualquer valor que nao seja um hash de 64 caracteres hex - garantia
--      estrutural de verdade, nao so cosmetica. Avaliado HMAC-SHA-256 com
--      segredo mantido so no backend em vez de SHA-256 simples - a
--      recomendacao e de aplicacao (fora do escopo de uma migration, que
--      nunca guarda o segredo), mas a coluna nova
--      versao_segredo_hmac viabiliza rotacionar esse segredo no futuro sem
--      invalidar codigos ja gravados com a versao anterior - mesmo
--      raciocinio ja usado por versao_kek em certificados.
--   3. invalidado_em (nulavel) + indice unico parcial
--      (sessao_id) WHERE invalidado_em IS NULL AND verificado_em IS NULL:
--      garante que so pode existir UM codigo "vivo" (nem invalidado, nem
--      ja verificado) por sessao a qualquer momento - o fluxo futuro que
--      gerar um codigo novo PRECISA invalidar o anterior na MESMA
--      transacao, ou a insercao do novo e rejeitada pela constraint
--      (atomicidade garantida pelo banco, nao por disciplina de
--      aplicacao). O limite de REENVIOS (quantos codigos uma sessao pode
--      gerar no total, distinto do limite de 5 TENTATIVAS de validar um
--      mesmo codigo) e uma contagem condicional sobre
--      codigos_verificacao_identidade (basta contar as linhas da sessao) -
--      mesmo caso ja documentado pelo "maximo 2 CSC ativos" da 0001: NAO
--      expresso aqui como constraint de banco (exigiria SELECT ... FOR
--      UPDATE antes do INSERT no codigo de aplicacao, fora do escopo de
--      uma migration de modelagem). O NUMERO desse limite e uma decisao de
--      negocio AINDA NAO aprovada - fica pendente de definicao pelo
--      usuario, nao inventada aqui.
--   4. CHECKs de validade endurecidos: expira_em > criado_em passa a ser
--      exigido tambem em sessoes_configuracao_fiscal e em
--      codigos_verificacao_identidade (antes so havia o teto maximo, nunca
--      o piso minimo) e tentativas passa a exigir tambem >= 0 (antes so
--      havia o teto de 5) - em ambos os casos, nada impedia uma data
--      invertida ou um contador negativo antes desta revisao.
--
-- Contrapartida de banco do Portal de Configuracao Fiscal por Link Seguro
-- (ver LEVANTAMENTO_PORTAL_CONFIGURACAO_FISCAL.md). Complementa, sem
-- reescrever, as migrations ja aplicadas:
--
-- 1) sessoes_configuracao_fiscal: sessao de configuracao aberta por um
--    sistema comercial (via /v1, etapa futura) ou manualmente pelo admin,
--    vinculada a um estabelecimento e a um ambiente (homologacao/producao -
--    cada ambiente tem sua propria sessao e suas proprias credenciais,
--    nunca misturadas). O token do link nunca e armazenado em texto puro -
--    so `token_hash`, reaproveitando o mesmo padrao ja usado por
--    apps/fiscal-api/src/seguranca/apiKeys.ts (CSPRNG + SHA-256, hash-only).
--
--    `email_destino` e NOT NULL e e sempre RECALCULADA por um trigger
--    BEFORE INSERT a partir de estabelecimentos.email no momento da
--    criacao da sessao (ver REVISAO, item 1) - isso impede estruturalmente
--    tanto a criacao de sessao para estabelecimento sem e-mail cadastrado
--    (decisao aprovada) quanto uma insercao direta informar um e-mail
--    diferente do cadastrado: o trigger sempre sobrescreve o valor
--    informado pelo verdadeiro e-mail do estabelecimento, e rejeita a
--    insercao se esse e-mail for nulo.
--
--    `expira_em` tem CHECK > criado_em (nunca uma data invertida) E
--    <= criado_em + 7 dias - o teto maximo aprovado (48h padrao / 7 dias
--    teto) fica garantido no banco, nao so por convencao de aplicacao.
--
-- 2) eventos_sessao_configuracao_fiscal: historico de criacao, acesso,
--    verificacao, conclusao, cancelamento e revogacao exigido pelos
--    principios arquiteturais do levantamento ("o processo precisa
--    registrar historico de criacao, acesso, conclusao, cancelamento e
--    substituicao das configuracoes"). Tabela separada (nao colunas da
--    propria sessao) porque uma sessao pode gerar varios eventos do mesmo
--    tipo ao longo do tempo (ex.: varias tentativas invalidas de
--    verificacao).
--
-- 3) codigos_verificacao_identidade: codigo de verificacao por e-mail
--    (decisao aprovada: autenticacao adicional do cliente = link + codigo
--    enviado ao e-mail ja cadastrado no estabelecimento). Tabela separada
--    da sessao (nao colunas da sessao) porque o cliente pode solicitar
--    reenvio do codigo mais de uma vez durante a vida de uma mesma sessao -
--    cada codigo gerado e uma linha propria, com seu proprio relogio de
--    expiracao e seu proprio contador de tentativas. `codigo_hash` tem
--    CHECK de formato (64 caracteres hex - hash HMAC-SHA-256/SHA-256, nunca
--    o codigo em texto puro - ver REVISAO, item 2), com `versao_segredo_hmac`
--    para rotacao futura do segredo (mantido so no backend, nunca nesta
--    tabela).
--    `invalidado_em` + indice unico parcial garantem um UNICO codigo vivo
--    por sessao (ver REVISAO, item 3). CHECK garante os limites aprovados
--    (validade > criado_em e <= 10 minutos; tentativas >= 0 e <= 5)
--    diretamente no banco.
--
-- 4) certificados (0001): ampliada, NUNCA recriada. Hoje a tabela nao tem
--    ambiente, situacao, fingerprint nem nenhum metadado de criptografia -
--    so o caminho do PFX no Storage e as datas de validade. Esta migration
--    adiciona exatamente o que a Etapa 1 pede:
--      - ambiente / situacao: mesmo padrao de backfill seguro ja usado pela
--        0007 para razao_social (ADD COLUMN nulavel -> UPDATE de
--        compatibilidade -> SET NOT NULL), mesmo a tabela estando vazia
--        hoje em producao - defensivo para qualquer ambiente onde a
--        migration seja reaplicada sobre dados legados reais.
--      - indice unico parcial (estabelecimento_id, ambiente) WHERE
--        situacao = 'ativo': garante estruturalmente "um certificado ativo
--        por estabelecimento+ambiente por vez" (a troca de certificado
--        exige primeiro marcar o antigo como 'substituido' - a propria
--        constraint rejeita a insercao de um segundo 'ativo' simultaneo).
--      - fingerprint: nulavel (nao ha como recalcular para eventual
--        registro legado sem o arquivo original), com UNIQUE
--        (estabelecimento_id, ambiente, fingerprint) - Postgres nao
--        colide UNIQUE entre NULLs, entao registros legados sem
--        fingerprint continuam validos.
--      - metadados de criptografia (dek_criptografada/dek_iv/
--        dek_tag_autenticacao/versao_kek, pfx_iv/pfx_tag_autenticacao,
--        senha_criptografada/senha_iv/senha_tag_autenticacao): apenas o
--        CONTRATO de colunas exigido pela secao 2-C da Etapa 1
--        ("podem ser definidos os campos e contratos necessarios para
--        receber a criptografia posteriormente"). Todas NULAVEIS nesta
--        etapa - NENHUMA KEK real e gerada aqui, nenhum modulo de
--        criptografia e implementado aqui. A estrategia de envelope
--        (AES-256-GCM, DEK por certificado, KEK no backend) e a ja
--        aprovada em LEVANTAMENTO_TECNICO.md secao 8.1/8.1.1 - nao
--        reaberta aqui, so recebe as colunas que ela vai precisar.
--        CHECK "tudo nulo ou tudo preenchido" impede registro
--        parcialmente gravado (corrompido) assim que o modulo real
--        comecar a popular estes campos.
--
--    csc_historico e configuracoes_fiscais NAO sao alteradas nesta
--    migration - ja estao corretamente modeladas (csc_historico ja e
--    ambiente-scoped com status ativo/revogado desde a 0001;
--    configuracoes_fiscais ja tem ambiente_ativo por estabelecimento).
--
-- 5) RLS: mesmo criterio ja usado em certificados/csc_historico (0003) e em
--    api_keys/autorizacoes_estabelecimento/permissoes_padrao_grupo/
--    excecoes_permissao_estabelecimento (0008) - sessao, evento e codigo de
--    verificacao sao sempre operacao de backend/administrativa, nunca tela
--    de CRUD exposta a `authenticated` diretamente (nem mesmo para o
--    titular dono do estabelecimento - o acesso ao fluxo de configuracao
--    acontece via logica de aplicacao controlada, nunca via SELECT direto
--    do painel). RLS habilitado, nenhuma policy para authenticated/anon -
--    so service_role (que ignora RLS) acessa.
--
-- NENHUMA tabela/coluna/trigger/policy ja aplicada (0001-0008) e alterada ou
-- removida aqui - apenas ADICOES (ALTER TABLE ... ADD COLUMN, CREATE TABLE).
--
-- FORA DO ESCOPO DESTA ETAPA (explicitamente, por restricao do pedido):
-- apps/portal, telas, envio de e-mail, endpoints HTTP, geracao de KEK real,
-- modulo de criptografia, substituicao dos certificados ficticios de
-- emissao.ts. Esta migration e so a Etapa 1 (banco de dados e estrutura de
-- seguranca) do Portal de Configuracao Fiscal por Link Seguro.

BEGIN;

-- =========================================================================
-- 1) sessoes_configuracao_fiscal
-- =========================================================================

CREATE TABLE sessoes_configuracao_fiscal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  ambiente text NOT NULL CHECK (ambiente IN ('homologacao', 'producao')),
  token_hash text NOT NULL,
  situacao text NOT NULL DEFAULT 'pendente' CHECK (
    situacao IN (
      'pendente',
      'aguardando_verificacao',
      'em_andamento',
      'concluida',
      'cancelada',
      'expirada',
      'revogada'
    )
  ),
  criado_por_tipo text NOT NULL CHECK (criado_por_tipo IN ('sistema_comercial', 'admin')),
  criado_por_sistema_comercial_id uuid REFERENCES sistemas_comerciais(id),
  criado_por_usuario_id uuid REFERENCES usuarios(id),
  -- Recalculada por trigger (trg_sessoes_configuracao_fiscal_email_destino,
  -- logo abaixo) a partir de estabelecimentos.email no momento da criacao -
  -- qualquer valor informado diretamente e sobrescrito. NAO e atualizada se
  -- o e-mail do estabelecimento mudar depois - a sessao sempre refere o
  -- destino realmente usado no envio.
  email_destino text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL,
  identidade_verificada_em timestamptz,
  consumido_em timestamptz,
  concluida_em timestamptz,
  cancelada_em timestamptz,
  revogada_em timestamptz,
  revogada_por_usuario_id uuid REFERENCES usuarios(id),
  UNIQUE (token_hash),
  CONSTRAINT sessoes_configuracao_fiscal_criador_consistente CHECK (
    (
      criado_por_tipo = 'sistema_comercial'
      AND criado_por_sistema_comercial_id IS NOT NULL
      AND criado_por_usuario_id IS NULL
    ) OR (
      criado_por_tipo = 'admin'
      AND criado_por_usuario_id IS NOT NULL
      AND criado_por_sistema_comercial_id IS NULL
    )
  ),
  -- Piso (nunca uma data invertida) e teto maximo aprovado de 7 dias,
  -- ambos garantidos no banco (nao so na aplicacao, que usa 48h como
  -- padrao dentro deste limite).
  CONSTRAINT sessoes_configuracao_fiscal_expiracao_valida CHECK (
    expira_em > criado_em AND expira_em <= criado_em + interval '7 days'
  )
);

CREATE INDEX idx_sessoes_configuracao_fiscal_estabelecimento_id
  ON sessoes_configuracao_fiscal (estabelecimento_id);

-- Indice parcial para a varredura de expiracao (job/consulta que so precisa
-- olhar sessoes ainda "vivas" - nunca as ja concluidas/canceladas/etc).
CREATE INDEX idx_sessoes_configuracao_fiscal_expira_em
  ON sessoes_configuracao_fiscal (expira_em)
  WHERE situacao NOT IN ('concluida', 'cancelada', 'revogada', 'expirada');

-- =========================================================================
-- 1.1) email_destino sempre recalculado a partir de estabelecimentos.email
-- (REVISAO, item 1) - mesmo padrao ja usado por trg_valida_cnpj_raiz (0001)
-- para uma validacao cruzada de tabela equivalente. Roda ANTES do INSERT,
-- entao qualquer valor de email_destino informado pelo chamador e
-- substituido pelo e-mail real do estabelecimento; se o estabelecimento
-- nao tiver e-mail cadastrado, a insercao e rejeitada aqui - nunca chega a
-- violar o NOT NULL da coluna.
-- =========================================================================

CREATE OR REPLACE FUNCTION public.trg_sessoes_configuracao_fiscal_define_email_destino()
RETURNS trigger AS $$
DECLARE
  v_email text;
BEGIN
  SELECT email INTO v_email FROM estabelecimentos WHERE id = NEW.estabelecimento_id;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento % nao possui e-mail cadastrado - nao e possivel criar sessao de configuracao fiscal.', NEW.estabelecimento_id;
  END IF;
  NEW.email_destino := v_email;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sessoes_configuracao_fiscal_email_destino
  BEFORE INSERT ON sessoes_configuracao_fiscal
  FOR EACH ROW EXECUTE FUNCTION public.trg_sessoes_configuracao_fiscal_define_email_destino();

-- =========================================================================
-- 2) eventos_sessao_configuracao_fiscal - historico de criacao, acesso,
--    verificacao, conclusao, cancelamento e revogacao
-- =========================================================================

CREATE TABLE eventos_sessao_configuracao_fiscal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sessao_id uuid NOT NULL REFERENCES sessoes_configuracao_fiscal(id),
  tipo_evento text NOT NULL CHECK (
    tipo_evento IN (
      'criada',
      'acessada',
      'verificacao_solicitada',
      'identidade_verificada',
      'tentativa_verificacao_invalida',
      'etapa_concluida',
      'concluida',
      'cancelada',
      'revogada',
      'expirada',
      'tentativa_reuso_token'
    )
  ),
  detalhe jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_eventos_sessao_configuracao_fiscal_sessao_id
  ON eventos_sessao_configuracao_fiscal (sessao_id);

-- =========================================================================
-- 3) codigos_verificacao_identidade - codigo de verificacao por e-mail
--    (6 digitos, validade 10 min, maximo 5 tentativas - decisoes aprovadas)
-- =========================================================================

CREATE TABLE codigos_verificacao_identidade (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sessao_id uuid NOT NULL REFERENCES sessoes_configuracao_fiscal(id),
  -- CHECK de formato (64 caracteres hex minusculos - digest de
  -- SHA-256/HMAC-SHA-256), nunca o codigo de 6 digitos em texto puro
  -- (REVISAO, item 2). Tipo `text` (nao `char(64)`, que faz blank-padding
  -- de valores mais curtos em vez de rejeita-los - ver REVISAO para o
  -- raciocinio completo). A escolha entre SHA-256 simples e HMAC-SHA-256
  -- com segredo no backend e de aplicacao, fora do escopo desta migration
  -- (que nunca guarda o segredo).
  codigo_hash text NOT NULL,
  -- Versao do segredo/pepper HMAC usado para gerar codigo_hash - viabiliza
  -- rotacionar o segredo no futuro sem invalidar codigos ja gravados com a
  -- versao anterior (mesmo raciocinio de versao_kek em certificados). O
  -- segredo em si NUNCA e armazenado aqui, so seu numero de versao.
  versao_segredo_hmac integer NOT NULL DEFAULT 1,
  criado_em timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL,
  tentativas integer NOT NULL DEFAULT 0,
  verificado_em timestamptz,
  -- Preenchida quando este codigo e superado por um codigo mais novo da
  -- mesma sessao (reenvio) - ver indice unico parcial abaixo.
  invalidado_em timestamptz,
  CONSTRAINT codigos_verificacao_identidade_tentativas_valida CHECK (tentativas BETWEEN 0 AND 5),
  CONSTRAINT codigos_verificacao_identidade_expiracao_valida CHECK (
    expira_em > criado_em AND expira_em <= criado_em + interval '10 minutes'
  ),
  -- Exatamente 64 caracteres hexadecimais minusculos - rejeita qualquer
  -- valor mal formado, em particular o proprio codigo de 6 digitos em
  -- texto puro (REVISAO, item 2).
  CONSTRAINT codigos_verificacao_identidade_hash_formato CHECK (codigo_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX idx_codigos_verificacao_identidade_sessao_id
  ON codigos_verificacao_identidade (sessao_id);

-- So pode existir UM codigo "vivo" (nem invalidado, nem ja verificado) por
-- sessao a qualquer momento (REVISAO, item 3) - o fluxo futuro que gerar um
-- codigo novo precisa invalidar o anterior (UPDATE ... SET invalidado_em =
-- now()) na MESMA transacao do INSERT do novo codigo, ou a insercao e
-- rejeitada por este indice - atomicidade garantida pelo banco, nao por
-- disciplina de aplicacao.
CREATE UNIQUE INDEX idx_codigos_verificacao_identidade_ativo_unico
  ON codigos_verificacao_identidade (sessao_id)
  WHERE invalidado_em IS NULL AND verificado_em IS NULL;

-- Limite de REENVIOS (quantos codigos uma sessao pode gerar no total - NAO
-- confundir com o limite de 5 TENTATIVAS de validar um mesmo codigo, acima)
-- e uma contagem condicional sobre as linhas desta tabela para a mesma
-- sessao - mesmo caso ja documentado pelo "maximo 2 CSC ativos" da 0001:
-- NAO expresso aqui como constraint de banco (exigiria SELECT ... FOR
-- UPDATE antes do INSERT no codigo de aplicacao). O NUMERO desse limite e
-- uma decisao de negocio AINDA NAO aprovada pelo usuario - pendente,
-- nao inventada aqui.

-- =========================================================================
-- 4) certificados (0001) - extensao, nunca recriacao
-- =========================================================================

-- 4.1) ambiente / situacao - mesmo padrao de backfill seguro da 0007
-- (ADD COLUMN nulavel -> UPDATE de compatibilidade -> SET NOT NULL).
ALTER TABLE certificados
  ADD COLUMN ambiente text,
  ADD COLUMN situacao text;

UPDATE certificados SET ambiente = 'homologacao' WHERE ambiente IS NULL;
UPDATE certificados SET situacao = 'ativo' WHERE situacao IS NULL;

ALTER TABLE certificados
  ALTER COLUMN ambiente SET NOT NULL,
  ALTER COLUMN situacao SET NOT NULL;

ALTER TABLE certificados
  ADD CONSTRAINT certificados_ambiente_check CHECK (ambiente IN ('homologacao', 'producao')),
  ADD CONSTRAINT certificados_situacao_check CHECK (situacao IN ('ativo', 'substituido', 'revogado'));

ALTER TABLE certificados
  ALTER COLUMN situacao SET DEFAULT 'ativo';

-- So um certificado 'ativo' por estabelecimento+ambiente ao mesmo tempo -
-- a troca de certificado exige marcar o antigo como 'substituido' antes
-- (ou a propria insercao do novo 'ativo' e rejeitada pela constraint).
CREATE UNIQUE INDEX idx_certificados_ativo_unico
  ON certificados (estabelecimento_id, ambiente)
  WHERE situacao = 'ativo';

-- 4.2) fingerprint - nulavel (nao ha como recalcular para registro legado
-- sem o arquivo original). UNIQUE com NULLs nao-colidentes preserva
-- qualquer registro legado sem fingerprint.
ALTER TABLE certificados
  ADD COLUMN fingerprint text,
  ADD CONSTRAINT certificados_fingerprint_unico UNIQUE (estabelecimento_id, ambiente, fingerprint);

-- 4.3) Metadados de criptografia - apenas o CONTRATO de colunas (secao 2-C
-- da Etapa 1). Todas nulaveis: nenhuma KEK real e gerada e nenhum modulo de
-- criptografia e implementado nesta etapa. A estrategia (AES-256-GCM, DEK
-- por certificado, KEK no backend) ja foi aprovada em
-- LEVANTAMENTO_TECNICO.md secao 8.1/8.1.1 - nao reaberta aqui.
ALTER TABLE certificados
  -- DEK (Data Encryption Key) gerada por certificado, ela mesma
  -- criptografada sob a KEK do backend. versao_kek viabiliza rotacao
  -- futura da KEK sem invalidar certificados ja gravados com a versao
  -- anterior.
  ADD COLUMN dek_criptografada text,
  ADD COLUMN dek_iv text,
  ADD COLUMN dek_tag_autenticacao text,
  ADD COLUMN versao_kek integer,
  -- IV e tag de autenticacao do PFX criptografado sob a DEK - o caminho
  -- do blob em si continua em pfx_criptografado_path (coluna ja existente
  -- desde a 0001, reaproveitada sem alteracao).
  ADD COLUMN pfx_iv text,
  ADD COLUMN pfx_tag_autenticacao text,
  -- Senha do PFX, criptografada sob a mesma DEK (IV proprio - GCM nunca
  -- reutiliza IV com a mesma chave). Referencia "a senha protegida"
  -- exigida pela secao 2-A-4 do pedido.
  ADD COLUMN senha_criptografada text,
  ADD COLUMN senha_iv text,
  ADD COLUMN senha_tag_autenticacao text,
  -- Ou todos os metadados de criptografia estao presentes, ou nenhum -
  -- nunca um registro parcialmente gravado (corrompido).
  ADD CONSTRAINT certificados_cripto_completa_ou_vazia CHECK (
    (
      dek_criptografada IS NULL AND dek_iv IS NULL AND dek_tag_autenticacao IS NULL
      AND versao_kek IS NULL
      AND pfx_iv IS NULL AND pfx_tag_autenticacao IS NULL
      AND senha_criptografada IS NULL AND senha_iv IS NULL AND senha_tag_autenticacao IS NULL
    ) OR (
      dek_criptografada IS NOT NULL AND dek_iv IS NOT NULL AND dek_tag_autenticacao IS NOT NULL
      AND versao_kek IS NOT NULL
      AND pfx_iv IS NOT NULL AND pfx_tag_autenticacao IS NOT NULL
      AND senha_criptografada IS NOT NULL AND senha_iv IS NOT NULL AND senha_tag_autenticacao IS NOT NULL
    )
  );

-- =========================================================================
-- 5) RLS - mesmo criterio ja usado em certificados/csc_historico (0003) e
--    em api_keys/autorizacoes_estabelecimento (0008): sessao, evento e
--    codigo de verificacao sao sempre operacao de backend/administrativa,
--    nunca tela de CRUD exposta a `authenticated` diretamente.
-- =========================================================================

ALTER TABLE sessoes_configuracao_fiscal ENABLE ROW LEVEL SECURITY;
ALTER TABLE eventos_sessao_configuracao_fiscal ENABLE ROW LEVEL SECURITY;
ALTER TABLE codigos_verificacao_identidade ENABLE ROW LEVEL SECURITY;
-- nenhuma policy para authenticated/anon em nenhuma das tres - mesmo padrao
-- ja usado por certificados/csc_historico desde a 0003 e por api_keys/
-- autorizacoes_estabelecimento desde a 0008. service_role continua
-- acessando normalmente (ignora RLS).

COMMIT;
