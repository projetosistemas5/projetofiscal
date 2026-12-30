-- Migration inicial do Motor Fiscal.
-- Fonte: LEVANTAMENTO_TECNICO.md, secao 8 (Modelo de banco de dados).
-- Gerada na Etapa E (Rodada 7) - etapa 2 do PLANO_DE_EXECUCAO.md.
--
-- IMPORTANTE: esta migration NAO foi aplicada a nenhum projeto Supabase real
-- ate a Etapa E ser expandida (ver RELATORIO_ETAPA_E.md) para incluir um
-- projeto Supabase real ja criado pelo usuario.
--
-- Envolta em transacao (BEGIN/COMMIT): se qualquer instrucao falhar, nada
-- fica aplicado (rollback automatico), evitando um schema parcial.

BEGIN;
-- Foi validada apenas em ambiente local, em memoria (pg-mem), por ausencia de
-- Docker/Postgres local no ambiente de execucao - ver RELATORIO_ETAPA_E.md para
-- o detalhamento desse impedimento e do que pg-mem conseguiu/nao conseguiu validar.
--
-- RLS (Row Level Security) e policies dependem de auth.uid() do Supabase Auth -
-- nao existem fora de um projeto Supabase real, e por isso NAO estao incluidas
-- nesta migration local. Ficam registradas como pendencia da Etapa 6 em diante
-- (quando um projeto Supabase real existir - decisao pendente, secao 8.2 do
-- LEVANTAMENTO_TECNICO.md).

-- Extensao necessaria para a EXCLUDE USING gist de regras_tributarias (achado F11 da auditoria).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- =========================================================================
-- empresas / estabelecimentos
-- =========================================================================

CREATE TABLE empresas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cnpj_raiz char(8) NOT NULL,
  razao_social text NOT NULL,
  regime_tributario smallint NOT NULL, -- CRT: 1=Simples Nacional, 2=Simples excesso sublimite, 3=Regime Normal
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE estabelecimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES empresas(id),
  cnpj char(14) NOT NULL CHECK (char_length(cnpj) = 14),
  inscricao_estadual text NOT NULL,
  uf char(2) NOT NULL,
  codigo_ibge_municipio char(7) NOT NULL,
  endereco jsonb NOT NULL,
  ambiente_padrao text NOT NULL DEFAULT 'homologacao' CHECK (ambiente_padrao IN ('homologacao', 'producao')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, inscricao_estadual, uf)
);

-- Os 8 primeiros digitos do CNPJ do estabelecimento devem bater com a raiz da empresa.
-- Isto NAO pode ser um CHECK constraint (Postgres nao permite subquery em CHECK) - por
-- isso e feito via trigger. (Corrigido nesta rodada: a versao anterior desta migration
-- usava um CHECK com subquery, que o proprio Postgres rejeitaria.)
CREATE OR REPLACE FUNCTION trg_valida_cnpj_raiz() RETURNS trigger AS $$
BEGIN
  IF left(NEW.cnpj, 8) <> (SELECT cnpj_raiz FROM empresas WHERE id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'Os 8 primeiros digitos do CNPJ do estabelecimento (%) nao batem com a raiz da empresa (%).', NEW.cnpj, NEW.empresa_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_estabelecimentos_valida_cnpj_raiz
  BEFORE INSERT OR UPDATE ON estabelecimentos
  FOR EACH ROW EXECUTE FUNCTION trg_valida_cnpj_raiz();
-- Nota (LEVANTAMENTO_TECNICO.md secao 8): CNPJ alfanumerico (NT 2026.004) ainda nao
-- e suportado por este CHECK - ele assume apenas digitos. Revisar antes de produzir
-- CNPJs alfanumericos reais.

-- =========================================================================
-- certificados / csc_historico / configuracoes_fiscais
-- =========================================================================

CREATE TABLE certificados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  pfx_criptografado_path text NOT NULL, -- caminho no Supabase Storage - PFX nunca em texto puro
  validade_inicio date NOT NULL,
  validade_fim date NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_certificados_validade_fim ON certificados (validade_fim);

CREATE TABLE csc_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  ambiente text NOT NULL CHECK (ambiente IN ('homologacao', 'producao')),
  identificador_csc text NOT NULL,
  csc_criptografado text NOT NULL,
  data_ativacao timestamptz NOT NULL DEFAULT now(),
  data_revogacao timestamptz,
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'revogado')),
  UNIQUE (estabelecimento_id, ambiente, identificador_csc)
);
-- Regra "maximo 2 CSC ativos" (achado F10): NAO expressa aqui como constraint de banco
-- (e uma contagem condicional) - ver RELATORIO_ETAPA_E.md / LEVANTAMENTO_TECNICO.md secao 8
-- para o requisito de SELECT ... FOR UPDATE antes do INSERT, que so pode ser exercitado
-- com codigo de aplicacao real (fora do escopo desta rodada, que e so modelagem).

CREATE TABLE configuracoes_fiscais (
  estabelecimento_id uuid PRIMARY KEY REFERENCES estabelecimentos(id),
  versao_qrcode text NOT NULL DEFAULT '2.00' CHECK (versao_qrcode IN ('2.00', '3.00')),
  ambiente_ativo text NOT NULL DEFAULT 'homologacao' CHECK (ambiente_ativo IN ('homologacao', 'producao')),
  serie_padrao integer NOT NULL DEFAULT 1
);

-- =========================================================================
-- produtos_fiscais / regras_tributarias
-- =========================================================================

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

CREATE TABLE regras_tributarias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_fiscal_id uuid REFERENCES produtos_fiscais(id), -- nulo = regra geral por NCM/UF
  ncm char(8),
  uf char(2),
  tributo text NOT NULL CHECK (tributo IN ('ICMS', 'PIS', 'COFINS', 'IBS', 'CBS', 'IS')),
  cst_csosn text NOT NULL,
  aliquota numeric(7, 4) NOT NULL,
  vigencia_inicio date NOT NULL,
  vigencia_fim date, -- nulo = regra ainda vigente (achado F11)
  CONSTRAINT chk_vigencia CHECK (vigencia_fim IS NULL OR vigencia_fim > vigencia_inicio),
  -- impede duas regras "vigentes" ao mesmo tempo para a mesma chave de escopo (achado F11)
  EXCLUDE USING gist (
    coalesce(produto_fiscal_id::text, '') WITH =,
    coalesce(ncm, '') WITH =,
    coalesce(uf, '') WITH =,
    tributo WITH =,
    daterange(vigencia_inicio, vigencia_fim, '[]') WITH &&
  )
);

-- =========================================================================
-- series / numeracao_controle
-- =========================================================================

CREATE TABLE series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  modelo char(2) NOT NULL DEFAULT '65',
  serie integer NOT NULL,
  UNIQUE (estabelecimento_id, modelo, serie)
);

CREATE TABLE numeracao_controle (
  serie_id uuid NOT NULL REFERENCES series(id),
  ambiente text NOT NULL CHECK (ambiente IN ('homologacao', 'producao')),
  ultimo_numero bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (serie_id, ambiente)
);

-- =========================================================================
-- solicitacoes_emissao / documentos_fiscais / itens_documento
-- =========================================================================

CREATE TABLE sistemas_comerciais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL
);

CREATE TABLE api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sistema_comercial_id uuid NOT NULL REFERENCES sistemas_comerciais(id),
  chave_hash text NOT NULL, -- hash, nunca texto puro
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE solicitacoes_emissao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sistema_comercial_id uuid NOT NULL REFERENCES sistemas_comerciais(id),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  identificador_idempotencia text NOT NULL,
  payload_hash char(64) NOT NULL, -- SHA-256 hex do payload original
  payload jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sistema_comercial_id, estabelecimento_id, identificador_idempotencia)
);

CREATE TABLE documentos_fiscais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_id uuid NOT NULL REFERENCES solicitacoes_emissao(id),
  serie_id uuid NOT NULL REFERENCES series(id),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  modelo char(2) NOT NULL DEFAULT '65',
  serie integer NOT NULL,
  numero bigint NOT NULL,
  ambiente text NOT NULL CHECK (ambiente IN ('homologacao', 'producao')),
  chave_acesso char(44) NOT NULL UNIQUE,
  status text NOT NULL CHECK (
    status IN (
      'pendente_retorno',
      'aguardando_transmissao_contingencia',
      'autorizado',
      'rejeitado',
      'cancelado',
      'denegado',
      'inutilizado'
    )
  ),
  protocolo text,
  xml_path text,
  danfe_path text,
  criado_em timestamptz NOT NULL DEFAULT now(),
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
  -- Campos previstos (NT 2026.012 "Preco de Gondola") - homologacao 25/01/2027 / producao
  -- 15/03/2027 (ver LEVANTAMENTO_TECNICO.md secao 8) - colunas ja preparadas, nulas por ora.
  v_un_com_final numeric(21, 10),
  v_prod_final numeric(15, 2),
  v_prod_final_tot numeric(15, 2),
  UNIQUE (documento_id, n_item)
);

CREATE TABLE eventos_fiscais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES documentos_fiscais(id),
  tipo_evento text NOT NULL CHECK (tipo_evento IN ('cancelamento', 'epec', 'carta_correcao')),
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

CREATE TABLE logs_transmissao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid REFERENCES documentos_fiscais(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  mensagem text NOT NULL -- sempre redigido antes de persistir - nunca certificado/senha/CSC/XML completo
);

-- =========================================================================
-- fila_processamento (outbox)
-- =========================================================================

CREATE TABLE fila_processamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'processando', 'concluida', 'falha_terminal')),
  tentativas integer NOT NULL DEFAULT 0,
  proxima_tentativa_em timestamptz,
  worker_id text,
  locked_at timestamptz,
  locked_until timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_fila_status_pendente ON fila_processamento (status) WHERE status = 'pendente';

-- =========================================================================
-- usuarios (interface administrativa)
-- =========================================================================

CREATE TABLE usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), -- corresponde a auth.users.id em um Supabase real
  email text NOT NULL UNIQUE
);

CREATE TABLE usuarios_empresas (
  usuario_id uuid NOT NULL REFERENCES usuarios(id),
  empresa_id uuid NOT NULL REFERENCES empresas(id),
  papel text NOT NULL,
  PRIMARY KEY (usuario_id, empresa_id)
);

COMMIT;
