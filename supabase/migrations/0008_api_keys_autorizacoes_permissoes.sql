-- Migration 0008 - NAO APLICADA a nenhum projeto Supabase real nesta etapa
-- (Etapa 6, secao 12: "nao aplicar migrations no Supabase remoto"). Mesmo
-- espirito das migrations 0006/0007: arquivo local apenas, criado para
-- quando a aplicacao for autorizada.
--
-- Contrapartida de banco da API de integracao /v1 (sistemas comerciais via
-- API Key). Complementa, sem reescrever, as migrations ja aplicadas:
--
-- 1) api_keys (0001) nao tinha descricao, revogacao nem ultimo uso - exigidos
--    pela secao 3 do pedido da Etapa 6 ("permitir identificacao por
--    descricao", "revogar chaves individualmente", "registrar data de
--    criacao, revogacao e ultima utilizacao"). Tambem faltava UNIQUE em
--    chave_hash (a API precisa localizar uma chave pelo hash com garantia de
--    nao-colisao estrutural, nao so probabilistica).
--
-- 2) sistemas_comerciais (0001/0002/0007) nao tinha `situacao` nem
--    `permissoes` - sao campos que ja existem no MODELO do painel
--    administrativo (apps/admin/src/lib/sistemasComerciais/types.ts,
--    SistemaComercial.situacao/permissoes), mas nunca foram persistidos no
--    banco real (o painel ainda roda só sobre localStorage). A secao 4 do
--    pedido da Etapa 6 exige confirmar "sistema comercial ativo" e "operacao
--    concedida ao sistema" no BACKEND - sem estas colunas isso seria
--    impossivel de verificar do lado do servidor. `permissoes` fica
--    restrita, por CHECK, ao subconjunto de OPERACOES_PROTEGIDAS com
--    aplicavelASistemaComercial=true (apps/admin/src/lib/permissoes/operacoes.ts)
--    - nunca o catalogo inteiro (operacoes de administracao/configuracoes
--    nunca sao delegaveis a um sistema comercial, mesma regra ja aplicada no
--    painel).
--
-- 3) autorizacoes_estabelecimento: nao existia NENHUMA tabela real para o
--    vinculo individual sistema-comercial <-> estabelecimento (so existia
--    como conceito no painel, types.ts: AutorizacaoEstabelecimento) - a
--    secao 5 do pedido exige persistir isso de verdade, com situacao
--    ativa/revogada, datas, e UNIQUE que impeca duplicidade.
--
-- 4) permissoes_padrao_grupo / excecoes_permissao_estabelecimento: idem - o
--    motor de permissoes de grupo (apps/admin/src/lib/gruposEmpresariais/
--    permissoesGrupo.ts) so existia sobre localStorage. A secao 4 do pedido
--    exige aplicar "padrao do grupo" e "excecao individual" no backend real
--    - sem estas duas tabelas isso seria impossivel. Mesmo shape exato do
--    modelo TypeScript ja aprovado (PermissaoPadraoGrupo/
--    ExcecaoPermissaoEstabelecimento), so dando a ele uma tabela.
--
-- NENHUMA tabela/coluna/trigger/policy ja aplicada (0001-0007) e alterada ou
-- removida aqui - apenas ADICOES (ALTER TABLE ... ADD COLUMN, CREATE TABLE).
--
-- LIMITACAO EXPLICITA (nao escondida): isto cria uma SEGUNDA implementacao
-- (em SQL) das mesmas regras que ja existem em TypeScript no painel
-- administrativo (que continua rodando so sobre localStorage, desconectado
-- do Supabase - fora do escopo desta etapa alterar isso). Ate o painel ser
-- conectado a um backend real, as duas implementacoes precisam ser mantidas
-- em paralelo manualmente caso a regra de negocio mude - risco aceito e
-- documentado explicitamente no relatorio da Etapa 6, nao uma omissao.

BEGIN;

-- =========================================================================
-- 1) api_keys - completar os campos exigidos pela secao 3 do pedido
-- =========================================================================

ALTER TABLE api_keys
  ADD COLUMN descricao text,
  ADD COLUMN revogada_em timestamptz,
  ADD COLUMN ultimo_uso_em timestamptz;

ALTER TABLE api_keys
  ADD CONSTRAINT api_keys_chave_hash_key UNIQUE (chave_hash);

CREATE INDEX idx_api_keys_sistema_comercial_id ON api_keys (sistema_comercial_id);

-- =========================================================================
-- 2) sistemas_comerciais - situacao + permissoes (campos que ja existem no
--    modelo do painel, nunca persistidos no banco real ate agora)
-- =========================================================================

ALTER TABLE sistemas_comerciais
  ADD COLUMN situacao text NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo', 'inativo')),
  ADD COLUMN permissoes text[] NOT NULL DEFAULT '{}'
    CHECK (
      permissoes <@ ARRAY[
        'consultar_estabelecimentos_autorizados',
        'consultar_configuracoes_fiscais',
        'emitir_nfce',
        'consultar_situacao_emissao',
        'consultar_documentos_fiscais',
        'consultar_xml',
        'solicitar_cancelamento',
        'consultar_eventos_fiscais'
      ]::text[]
    );

-- =========================================================================
-- 3) autorizacoes_estabelecimento - vinculo individual sistema comercial <->
--    estabelecimento (secao 5 do pedido). Espelha exatamente
--    apps/admin/src/lib/sistemasComerciais/types.ts (AutorizacaoEstabelecimento).
-- =========================================================================

CREATE TABLE autorizacoes_estabelecimento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sistema_comercial_id uuid NOT NULL REFERENCES sistemas_comerciais(id),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  situacao text NOT NULL DEFAULT 'autorizado' CHECK (situacao IN ('autorizado', 'revogado')),
  autorizado_em timestamptz NOT NULL DEFAULT now(),
  revogado_em timestamptz,
  UNIQUE (sistema_comercial_id, estabelecimento_id)
);
CREATE INDEX idx_autorizacoes_estabelecimento_estabelecimento_id ON autorizacoes_estabelecimento (estabelecimento_id);

-- =========================================================================
-- 4) permissoes_padrao_grupo / excecoes_permissao_estabelecimento - espelham
--    exatamente apps/admin/src/lib/gruposEmpresariais/permissoesGrupo.ts
--    (PermissaoPadraoGrupo/ExcecaoPermissaoEstabelecimento).
-- =========================================================================

CREATE TABLE permissoes_padrao_grupo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo_empresarial_id uuid NOT NULL REFERENCES grupos_empresariais(id),
  operacao text NOT NULL,
  permitido boolean NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (grupo_empresarial_id, operacao)
);

CREATE TABLE excecoes_permissao_estabelecimento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  operacao text NOT NULL,
  permitido boolean NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (estabelecimento_id, operacao)
);

-- =========================================================================
-- 5) RLS - mesmo criterio ja usado em api_keys/usuarios_empresas (0001/0003):
--    gestao de API Key, autorizacao e permissao de grupo e sempre operacao
--    de backend/administrativa, nunca tela de CRUD exposta a `authenticated`
--    diretamente. So service_role (que ignora RLS) acessa.
-- =========================================================================

ALTER TABLE autorizacoes_estabelecimento ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissoes_padrao_grupo ENABLE ROW LEVEL SECURITY;
ALTER TABLE excecoes_permissao_estabelecimento ENABLE ROW LEVEL SECURITY;
-- nenhuma policy para authenticated/anon em nenhuma das tres - mesmo padrao
-- ja usado por api_keys desde a 0003.

COMMIT;
