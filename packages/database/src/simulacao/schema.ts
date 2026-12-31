/**
 * Schema REDUZIDO e ISOLADO, exclusivo do ambiente de simulação local (Etapa 5.5).
 *
 * NAO e as migrations reais (supabase/migrations/0001-0005), nem as substitui.
 * Espelha os nomes/tipos de coluna das tabelas reais relevantes ao fluxo de
 * emissao, mas deliberadamente SEM: RLS, papeis (anon/authenticated/service_role),
 * GRANT, schema `auth`, gatilhos PL/pgSQL - nada disso existe fora do Supabase
 * real, e pg-mem nao suporta a maior parte de forma confiavel (ver
 * docs/ETAPA_5_5_SIMULACAO_FISCAL.md, secao 3.1).
 *
 * A coluna `ambiente`, em toda tabela que a tem, aceita EXCLUSIVAMENTE o valor
 * 'simulacao' - impossibilidade estrutural (nao so por codigo de aplicacao) de
 * uma linha de homologacao/producao entrar neste banco.
 */
export const SCHEMA_SIMULACAO_SQL = `
CREATE TABLE empresas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cnpj_raiz char(8) NOT NULL,
  razao_social text NOT NULL,
  regime_tributario smallint NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE estabelecimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES empresas(id),
  cnpj char(14) NOT NULL,
  inscricao_estadual text NOT NULL,
  uf char(2) NOT NULL,
  codigo_ibge_municipio char(7) NOT NULL,
  endereco jsonb NOT NULL,
  ambiente_padrao text NOT NULL DEFAULT 'simulacao' CHECK (ambiente_padrao IN ('simulacao')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, inscricao_estadual, uf)
);

CREATE TABLE produtos_fiscais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES empresas(id),
  codigo_interno text NOT NULL,
  ncm char(8) NOT NULL,
  cest char(7),
  origem smallint NOT NULL,
  cfop_padrao char(4) NOT NULL,
  unidade text NOT NULL,
  gtin text,
  UNIQUE (empresa_id, codigo_interno)
);

CREATE TABLE sistemas_comerciais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES empresas(id),
  nome text NOT NULL
);

CREATE TABLE series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  modelo char(2) NOT NULL DEFAULT '65',
  serie integer NOT NULL,
  UNIQUE (estabelecimento_id, modelo, serie)
);

CREATE TABLE numeracao_controle (
  serie_id uuid NOT NULL REFERENCES series(id),
  ambiente text NOT NULL CHECK (ambiente IN ('simulacao')),
  ultimo_numero bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (serie_id, ambiente)
);

CREATE TABLE solicitacoes_emissao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sistema_comercial_id uuid NOT NULL REFERENCES sistemas_comerciais(id),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  identificador_idempotencia text NOT NULL,
  payload_hash char(64) NOT NULL,
  payload jsonb NOT NULL,
  documento_id uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sistema_comercial_id, estabelecimento_id, identificador_idempotencia)
);

CREATE TABLE documentos_fiscais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- UNIQUE (nao so NOT NULL REFERENCES): reforca no banco, nao so na logica
  -- de aplicacao, que uma solicitacao nunca gera mais de um documento
  -- (achado M3 da auditoria da Etapa 5.5 - RELATORIO_AUDITORIA_ETAPA_5_5.md).
  solicitacao_id uuid NOT NULL UNIQUE REFERENCES solicitacoes_emissao(id),
  serie_id uuid NOT NULL REFERENCES series(id),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  modelo char(2) NOT NULL DEFAULT '65',
  serie integer NOT NULL,
  numero bigint NOT NULL,
  ambiente text NOT NULL CHECK (ambiente IN ('simulacao')),
  chave_acesso char(44) NOT NULL UNIQUE,
  -- 'situacao_desconhecida' (Etapa 5.6, achado M2): usado SOMENTE quando uma
  -- falha de comunicacao ocorre apos uma transmissao potencialmente
  -- realizada (ex.: timeout aguardando resposta) - nunca para uma falha
  -- comprovadamente anterior ao envio, e nunca como substituto de
  -- 'rejeitado' (que exige uma rejeicao fiscal confirmada). Ver
  -- apps/fiscal-api/src/servicos/statusErroComunicacao.ts.
  status text NOT NULL CHECK (
    status IN (
      'pendente_retorno',
      'autorizado',
      'rejeitado',
      'cancelado',
      'erro_comunicacao',
      'situacao_desconhecida'
    )
  ),
  protocolo text,
  codigo_rejeicao text,
  motivo_rejeicao text,
  xml text,
  xml_assinado text,
  cenario_simulado text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (estabelecimento_id, modelo, serie, numero, ambiente)
);

CREATE TABLE itens_documento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES documentos_fiscais(id),
  produto_fiscal_id uuid NOT NULL REFERENCES produtos_fiscais(id),
  n_item integer NOT NULL,
  quantidade numeric(15, 4) NOT NULL,
  valor_unitario numeric(21, 10) NOT NULL,
  valor_produto numeric(15, 2) NOT NULL,
  valor_icms numeric(15, 2) NOT NULL DEFAULT 0,
  UNIQUE (documento_id, n_item)
);

CREATE TABLE eventos_fiscais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES documentos_fiscais(id),
  tipo_evento text NOT NULL CHECK (tipo_evento IN ('cancelamento')),
  detalhe jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE protocolos_transmissao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES documentos_fiscais(id),
  tentativa integer NOT NULL,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  resposta_bruta text,
  codigo text,
  sucesso boolean NOT NULL DEFAULT false
);

CREATE TABLE fila_processamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'processando', 'concluida', 'falha_terminal')),
  tentativas integer NOT NULL DEFAULT 0,
  proxima_tentativa_em timestamptz,
  erro text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
`;
