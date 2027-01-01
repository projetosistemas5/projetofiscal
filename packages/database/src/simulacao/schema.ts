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
import { CENARIOS_SIMULADOS } from "@motor-fiscal/fiscal-core";

/**
 * Lista SQL dos valores validos de cenario_simulado, derivada de
 * CENARIOS_SIMULADOS (fiscal-core) - nunca escrita a mao aqui (Etapa 5.8,
 * achado M6): uma unica fonte de verdade para o tipo TypeScript, o enum Zod
 * do corpo HTTP (tiposApi.ts) e este CHECK do banco.
 */
const CENARIOS_SIMULADOS_SQL = CENARIOS_SIMULADOS.map((c) => `'${c}'`).join(", ");

export const SCHEMA_SIMULACAO_SQL = `
CREATE TABLE empresas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cnpj_raiz char(8) NOT NULL,
  razao_social text NOT NULL,
  regime_tributario smallint NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- grupos_empresariais: versao REDUZIDA do equivalente real (supabase/migrations/
-- 0006), so com o minimo que a avaliacao de permissoes (Etapa 6) precisa:
-- situacao (ativo/arquivado) e referencia de controladora. Sem
-- historico_controladora_grupo (nao consumido por nenhuma logica da Etapa 6).
CREATE TABLE grupos_empresariais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  situacao text NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo', 'arquivado')),
  estabelecimento_controlador_id uuid
);

CREATE TABLE estabelecimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES empresas(id),
  -- razao_social: espelha supabase/migrations/0007 (secao 1), que moveu este
  -- dado para o proprio estabelecimento (principal cadastro independente) -
  -- usado pelo endpoint GET /v1/estabelecimentos (Etapa 6).
  razao_social text NOT NULL,
  cnpj char(14) NOT NULL,
  inscricao_estadual text NOT NULL,
  uf char(2) NOT NULL,
  codigo_ibge_municipio char(7) NOT NULL,
  endereco jsonb NOT NULL,
  ambiente_padrao text NOT NULL DEFAULT 'simulacao' CHECK (ambiente_padrao IN ('simulacao')),
  -- Titularidade tecnica (espelha supabase/migrations/0006/0007, reduzido):
  -- NULL = estabelecimento independente, preenchido = integra o grupo.
  grupo_empresarial_id uuid REFERENCES grupos_empresariais(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, inscricao_estadual, uf)
);

-- configuracoes_fiscais: espelha supabase/migrations/0001 (mesmas colunas),
-- usada pelo endpoint GET /v1/estabelecimentos/:id/configuracao (Etapa 6).
CREATE TABLE configuracoes_fiscais (
  estabelecimento_id uuid PRIMARY KEY REFERENCES estabelecimentos(id),
  versao_qrcode text NOT NULL DEFAULT '2.00' CHECK (versao_qrcode IN ('2.00', '3.00')),
  ambiente_ativo text NOT NULL DEFAULT 'homologacao' CHECK (ambiente_ativo IN ('homologacao', 'producao')),
  serie_padrao integer NOT NULL DEFAULT 1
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

-- situacao/permissoes: espelham supabase/migrations/0008 (reduzido) - campos
-- que ja existiam no MODELO do painel administrativo
-- (apps/admin/src/lib/sistemasComerciais/types.ts), nunca antes persistidos
-- neste schema de simulacao. Necessarios para a API /v1 (Etapa 6) avaliar
-- "sistema ativo" e "operacao concedida" no backend.
CREATE TABLE sistemas_comerciais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES empresas(id),
  nome text NOT NULL,
  situacao text NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo', 'inativo')),
  -- titular_id (espelha supabase/migrations/0007 - sem a tabela titulares
  -- aqui, que este schema reduzido nao replica): NULL = titularidade ainda
  -- nao resolvida/ambigua. Usado so para a validacao de "titularidade
  -- resolvida" antes de conceder uma autorizacao (Etapa 6, secao 5) - nunca
  -- para a autenticacao em si.
  titular_id uuid,
  -- Sem CHECK de valores validos aqui (ao contrario da migration 0008 real):
  -- pg-mem nao suporta o operador de contencao de array <@ ('operator does
  -- not exist: text[] <@ text[]'), e tentar recria-lo quebraria a criacao da
  -- tabela para TODOS os testes deste pacote de simulacao. A validacao dos
  -- valores permitidos de permissoes e feita em codigo de aplicacao
  -- (OPERACOES_SISTEMA_COMERCIAL, @motor-fiscal/shared) e, no Postgres real,
  -- pela propria migration 0008.
  permissoes text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sistema_comercial_id uuid NOT NULL REFERENCES sistemas_comerciais(id),
  chave_hash text NOT NULL UNIQUE,
  descricao text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  revogada_em timestamptz,
  ultimo_uso_em timestamptz
);

CREATE TABLE autorizacoes_estabelecimento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sistema_comercial_id uuid NOT NULL REFERENCES sistemas_comerciais(id),
  estabelecimento_id uuid NOT NULL REFERENCES estabelecimentos(id),
  situacao text NOT NULL DEFAULT 'autorizado' CHECK (situacao IN ('autorizado', 'revogado')),
  autorizado_em timestamptz NOT NULL DEFAULT now(),
  revogado_em timestamptz,
  UNIQUE (sistema_comercial_id, estabelecimento_id)
);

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
  -- Etapa 5.10, Bloco C (RELATORIO_DIAGNOSTICO_ETAPA_5_9.md): conta quantas
  -- vezes uma rotina de recuperacao de solicitacoes orfas (documento_id ainda
  -- NULL, ja antiga o suficiente para presumir que o processo original morreu)
  -- tentou retomar esta solicitacao. Nunca incrementada pelo fluxo normal de
  -- emissao - so por recuperacaoOrfas.ts.
  tentativas_recuperacao integer NOT NULL DEFAULT 0,
  -- Etapa 5.10, Bloco D (correcao pos-achado de duplicidade real sob
  -- concorrencia genuina - ver comentario em recuperacaoOrfas.ts): marca
  -- QUANDO a ultima tentativa de reivindicacao desta orfa foi feita.
  -- tentativas_recuperacao sozinha NAO basta para exclusividade - ela so
  -- impede retomadas infinitas, nunca impede que DUAS reivindicacoes quase
  -- simultaneas vejam o MESMO contador (ex.: 0 -> 1) e as DUAS considerem a
  -- linha elegivel. Esta coluna e o marcador exclusivo de verdade: enquanto
  -- estiver "recente" (dentro do cooldown), a linha fica fora da selecao,
  -- fechando exatamente a janela entre o COMMIT da reivindicacao e o COMMIT
  -- da criacao do documento (quando a reivindicacao nao pode mais segurar o
  -- lock da linha - ver recuperacaoOrfas.ts).
  recuperacao_reivindicada_em timestamptz,
  -- Etapa 5.11 (correcao dos achados criticos 1 e 2 de
  -- RELATORIO_AUDITORIA_ETAPA_5_10.md): fencing token de reivindicacao.
  -- recuperacao_reivindicada_em (cooldown) decide SO quando uma NOVA
  -- reivindicacao pode comecar - nunca protege um worker que ja comecou a
  -- trabalhar de DESCOBRIR que perdeu a reivindicacao (o cooldown expirar e
  -- outro worker reivindicar de novo nao avisa, por si so, o worker antigo).
  -- recuperacao_epoca resolve exatamente essa lacuna: incrementado
  -- atomicamente na MESMA transacao (FOR UPDATE) que reivindica a orfa -
  -- como essa transacao e serializada pelo lock da linha, so pode existir
  -- UMA reivindicacao com a epoca mais recente a qualquer instante. Quem
  -- reivindicou guarda sua epoca; antes de qualquer trabalho caro/irreversivel
  -- (numeracao, insercao do documento), reconfirma que a epoca no banco ainda
  -- e a mesma - se nao for, outra reivindicacao ja a sucedeu, e o worker
  -- antigo aborta em vez de concluir a operacao (ver recuperacaoOrfas.ts).
  recuperacao_epoca integer NOT NULL DEFAULT 0,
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
  -- CHECK (Etapa 5.8, achado M6 - RELATORIO_AUDITORIA_ETAPA_5_5.md): restringe
  -- aos valores de CENARIOS_SIMULADOS (fiscal-core) - NULL continua permitido
  -- (semantica SQL padrao: uma linha de CHECK so falha quando a expressao da
  -- FALSE, nunca quando da NULL), ja que nem todo documento tem um cenario
  -- simulado definido.
  cenario_simulado text CHECK (cenario_simulado IN (${CENARIOS_SIMULADOS_SQL})),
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
