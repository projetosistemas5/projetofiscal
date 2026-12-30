-- Migration 0003.
--
-- Habilita Row Level Security em todas as 20 tabelas do schema public e cria
-- as policies, conforme a matriz proposta em RELATORIO_CONSOLIDACAO_TECNICA.md
-- (secao 2.2). Resumo das regras gerais adotadas:
--
-- - anon: sem nenhum acesso a nenhuma tabela de negocio (nunca usado para
--   dado fiscal sensivel - LEVANTAMENTO_TECNICO.md secao 8.1).
-- - authenticated: usuario logado via Supabase Auth (interface administrativa),
--   sempre filtrado por auth.uid() atraves de usuarios_empresas - nunca por um
--   empresa_id/estabelecimento_id vindo direto do cliente.
-- - service_role: ignora RLS inteiramente - uso exclusivo do backend fiscal
--   (apps/fiscal-api), nunca do frontend. RLS e defesa em profundidade, nao a
--   unica camada (a aplicacao deve revalidar o escopo da API key do sistema
--   comercial antes de qualquer operacao).
-- - Tabelas sem nenhuma policy para authenticated ficam com RLS habilitado e
--   acesso negado por padrao para esse papel (certificados, csc_historico,
--   api_keys, solicitacoes_emissao, fila_processamento, numeracao_controle
--   e sistemas_comerciais/usuarios_empresas em escrita) - so service_role
--   acessa.
--
-- Pre-requisito logico (nao tecnico): migration 0002 ja precisa ter sido
-- aplicada (sistemas_comerciais.empresa_id e o trigger auth.users->usuarios).

BEGIN;

-- =========================================================================
-- Funcoes auxiliares (STABLE, security invoker - rodam como o usuario que
-- consulta, sujeitas as proprias policies das tabelas que consultam; nao ha
-- recursao problematica porque cada uma so filtra pelas linhas do proprio
-- usuario, o que e exatamente o que a policy da tabela consultada tambem
-- impoe).
-- =========================================================================

CREATE OR REPLACE FUNCTION public.minhas_empresas()
RETURNS SETOF uuid
LANGUAGE sql STABLE AS $$
  SELECT empresa_id FROM usuarios_empresas WHERE usuario_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.minhas_empresas_admin()
RETURNS SETOF uuid
LANGUAGE sql STABLE AS $$
  SELECT empresa_id FROM usuarios_empresas WHERE usuario_id = auth.uid() AND papel = 'admin';
$$;

CREATE OR REPLACE FUNCTION public.meus_estabelecimentos()
RETURNS SETOF uuid
LANGUAGE sql STABLE AS $$
  SELECT id FROM estabelecimentos WHERE empresa_id IN (SELECT minhas_empresas());
$$;

CREATE OR REPLACE FUNCTION public.meus_documentos()
RETURNS SETOF uuid
LANGUAGE sql STABLE AS $$
  SELECT id FROM documentos_fiscais WHERE estabelecimento_id IN (SELECT meus_estabelecimentos());
$$;

-- =========================================================================
-- empresas / estabelecimentos
-- =========================================================================

ALTER TABLE empresas ENABLE ROW LEVEL SECURITY;
CREATE POLICY empresas_select ON empresas
  FOR SELECT TO authenticated
  USING (id IN (SELECT minhas_empresas()));

ALTER TABLE estabelecimentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY estabelecimentos_select ON estabelecimentos
  FOR SELECT TO authenticated
  USING (empresa_id IN (SELECT minhas_empresas()));

-- =========================================================================
-- certificados / csc_historico - zero acesso para authenticated/anon
-- =========================================================================

ALTER TABLE certificados ENABLE ROW LEVEL SECURITY;
ALTER TABLE csc_historico ENABLE ROW LEVEL SECURITY;
-- nenhuma policy criada = acesso negado por padrao para authenticated/anon;
-- service_role continua acessando normalmente (ignora RLS).

-- =========================================================================
-- configuracoes_fiscais
-- =========================================================================

ALTER TABLE configuracoes_fiscais ENABLE ROW LEVEL SECURITY;
CREATE POLICY configuracoes_fiscais_select ON configuracoes_fiscais
  FOR SELECT TO authenticated
  USING (estabelecimento_id IN (SELECT meus_estabelecimentos()));

-- =========================================================================
-- produtos_fiscais / regras_tributarias
-- =========================================================================

ALTER TABLE produtos_fiscais ENABLE ROW LEVEL SECURITY;
CREATE POLICY produtos_fiscais_select ON produtos_fiscais
  FOR SELECT TO authenticated
  USING (empresa_id IN (SELECT minhas_empresas()));
CREATE POLICY produtos_fiscais_insert ON produtos_fiscais
  FOR INSERT TO authenticated
  WITH CHECK (empresa_id IN (SELECT minhas_empresas()));
CREATE POLICY produtos_fiscais_update ON produtos_fiscais
  FOR UPDATE TO authenticated
  USING (empresa_id IN (SELECT minhas_empresas()))
  WITH CHECK (empresa_id IN (SELECT minhas_empresas()));
-- sem policy de DELETE: excluir produto fica bloqueado para authenticated
-- (alem de, na pratica, violar a FK de itens_documento se ja usado).

ALTER TABLE regras_tributarias ENABLE ROW LEVEL SECURITY;
CREATE POLICY regras_tributarias_select ON regras_tributarias
  FOR SELECT TO authenticated
  USING (
    produto_fiscal_id IS NULL
    OR produto_fiscal_id IN (SELECT id FROM produtos_fiscais WHERE empresa_id IN (SELECT minhas_empresas()))
  );
-- sem policy de escrita: alteracao de regra tributaria e processo controlado,
-- nao tela de CRUD - so service_role.

-- =========================================================================
-- series / numeracao_controle
-- =========================================================================

ALTER TABLE series ENABLE ROW LEVEL SECURITY;
CREATE POLICY series_select ON series
  FOR SELECT TO authenticated
  USING (estabelecimento_id IN (SELECT meus_estabelecimentos()));
CREATE POLICY series_insert ON series
  FOR INSERT TO authenticated
  WITH CHECK (estabelecimento_id IN (SELECT meus_estabelecimentos()));
-- sem policy de UPDATE/DELETE: mudar/excluir serie ja em uso e sensivel
-- demais para ficar num CRUD simples.

ALTER TABLE numeracao_controle ENABLE ROW LEVEL SECURITY;
CREATE POLICY numeracao_controle_select ON numeracao_controle
  FOR SELECT TO authenticated
  USING (
    serie_id IN (SELECT id FROM series WHERE estabelecimento_id IN (SELECT meus_estabelecimentos()))
  );
-- nenhuma policy de escrita para authenticated, em nenhuma hipotese - nucleo
-- do controle antiduplicidade, so o incremento atomico do fiscal-core
-- (service_role) pode escrever aqui.

-- =========================================================================
-- sistemas_comerciais / api_keys
-- =========================================================================

ALTER TABLE sistemas_comerciais ENABLE ROW LEVEL SECURITY;
CREATE POLICY sistemas_comerciais_select ON sistemas_comerciais
  FOR SELECT TO authenticated
  USING (empresa_id IN (SELECT minhas_empresas()));
CREATE POLICY sistemas_comerciais_insert ON sistemas_comerciais
  FOR INSERT TO authenticated
  WITH CHECK (empresa_id IN (SELECT minhas_empresas()));
CREATE POLICY sistemas_comerciais_update ON sistemas_comerciais
  FOR UPDATE TO authenticated
  USING (empresa_id IN (SELECT minhas_empresas()))
  WITH CHECK (empresa_id IN (SELECT minhas_empresas()));

ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
-- nenhuma policy: chave_hash nunca deve ser legivel por nenhum client,
-- gestao de API keys e funcao administrativa do backend (service_role).

-- =========================================================================
-- solicitacoes_emissao / documentos_fiscais / itens_documento
-- =========================================================================

ALTER TABLE solicitacoes_emissao ENABLE ROW LEVEL SECURITY;
-- nenhuma policy: escrita e sempre via backend fiscal respondendo a um
-- sistema comercial, nao e tela de usuario.

ALTER TABLE documentos_fiscais ENABLE ROW LEVEL SECURITY;
CREATE POLICY documentos_fiscais_select ON documentos_fiscais
  FOR SELECT TO authenticated
  USING (estabelecimento_id IN (SELECT meus_estabelecimentos()));
-- sem policy de escrita: todo o ciclo de vida do documento (emitir, cancelar,
-- inutilizar) e exclusivo do fiscal-core via service_role.

ALTER TABLE itens_documento ENABLE ROW LEVEL SECURITY;
CREATE POLICY itens_documento_select ON itens_documento
  FOR SELECT TO authenticated
  USING (documento_id IN (SELECT meus_documentos()));

-- =========================================================================
-- eventos_fiscais / protocolos_transmissao / logs_transmissao
-- =========================================================================

ALTER TABLE eventos_fiscais ENABLE ROW LEVEL SECURITY;
CREATE POLICY eventos_fiscais_select ON eventos_fiscais
  FOR SELECT TO authenticated
  USING (documento_id IN (SELECT meus_documentos()));

ALTER TABLE protocolos_transmissao ENABLE ROW LEVEL SECURITY;
CREATE POLICY protocolos_transmissao_select ON protocolos_transmissao
  FOR SELECT TO authenticated
  USING (documento_id IN (SELECT meus_documentos()));

ALTER TABLE logs_transmissao ENABLE ROW LEVEL SECURITY;
CREATE POLICY logs_transmissao_select ON logs_transmissao
  FOR SELECT TO authenticated
  USING (
    documento_id IN (SELECT meus_documentos())
    AND EXISTS (
      SELECT 1 FROM documentos_fiscais d
      JOIN estabelecimentos e ON e.id = d.estabelecimento_id
      WHERE d.id = logs_transmissao.documento_id
        AND e.empresa_id IN (SELECT minhas_empresas_admin())
    )
  );
-- logs tecnicos sao mais sensiveis que o proprio documento - restrito a
-- usuarios com papel='admin' na empresa dona do documento, nao qualquer
-- usuario vinculado a ela.

-- =========================================================================
-- fila_processamento (outbox) - 100% interno, sem empresa_id
-- =========================================================================

ALTER TABLE fila_processamento ENABLE ROW LEVEL SECURITY;
-- nenhuma policy: nunca exposto a nenhum client role.

-- =========================================================================
-- usuarios / usuarios_empresas
-- =========================================================================

ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;
CREATE POLICY usuarios_select_proprio ON usuarios
  FOR SELECT TO authenticated
  USING (id = auth.uid());
CREATE POLICY usuarios_update_proprio ON usuarios
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());
-- sem policy de INSERT para authenticated: a linha e criada pelo trigger
-- SECURITY DEFINER da migration 0002, nao pelo proprio usuario.

ALTER TABLE usuarios_empresas ENABLE ROW LEVEL SECURITY;
CREATE POLICY usuarios_empresas_select_proprio ON usuarios_empresas
  FOR SELECT TO authenticated
  USING (usuario_id = auth.uid());
-- sem policy de escrita nesta fase: conceder/revogar papel e operacao de
-- governanca sensivel, comeca restrita a service_role ate existir um papel
-- 'admin' testado e maduro (ver RELATORIO_CONSOLIDACAO_TECNICA.md secao 2.2).

COMMIT;
