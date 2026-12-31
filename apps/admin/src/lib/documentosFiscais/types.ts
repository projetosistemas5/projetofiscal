import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";
import type { StatusDocumentoFiscal } from "@/lib/types";

/**
 * Dominio de MONITORAMENTO de documentos fiscais (Etapa 5). Diferença
 * deliberada em relação aos domínios de cadastro (Etapas 2-4): este módulo
 * não tem nenhuma tela de criação/edição e NÃO persiste nada em
 * localStorage. Os dados aqui representam informação que, na versão real do
 * sistema, virá de consultas ao backend (apps/fiscal-api) - o painel apenas
 * exibe; não há "edição" de um documento fiscal pelo administrador. Por
 * isso os dados de demonstração são um array estático em memória (seed.ts),
 * e os "serviços" deste domínio (documentosFiscaisService.ts) são apenas
 * funções de leitura/filtro, nunca de escrita.
 *
 * Vocabulário: todo campo abaixo foi conferido contra o schema real do
 * motor fiscal simulado (packages/database/src/simulacao/schema.ts) e os
 * tipos de autorização (packages/fiscal-core/src/autorizacao/tipos.ts).
 * Nenhum nome de status, cenário ou campo foi inventado.
 *
 * Divergência conhecida (documentada, não resolvida aqui): o schema real
 * restringe `documentos_fiscais.ambiente` apenas a `'simulacao'` (CHECK).
 * Este painel administrativo, desde a Etapa 2, usa a convenção
 * `'homologacao' | 'producao'` (ver Estabelecimento.ambiente) para todas as
 * suas telas. Para manter a experiência coerente entre os módulos do
 * painel, os documentos de demonstração aqui usam essa mesma convenção
 * administrativa (sempre `'homologacao'`, já que o projeto nunca transmite
 * para produção sem autorização expressa) em vez do valor literal do banco
 * real. A reconciliação dessa nomenclatura entre painel e motor fiscal é
 * uma pendência para quando a integração real existir.
 */

/**
 * Espelha `CenarioSimulado` de packages/fiscal-core/src/autorizacao/tipos.ts
 * - fonte única da verdade para os cenários que o provedor fictício de
 * autorização sabe produzir. Não inventar cenários novos aqui.
 */
export type CenarioSimulado =
  | "autorizacao"
  | "rejeicao_781"
  | "rejeicao_ficticia_9999"
  | "timeout"
  | "indisponivel"
  | "resposta_invalida";

/**
 * Além dos cenários acima (que vêm do provedor de autorização), o motor
 * real também rejeita por falha de validação de schema ANTES de chamar o
 * provedor (ver `codigo_rejeicao = 'XSD'` em
 * apps/fiscal-api/src/servicos/emissao.ts). Para o painel, tratamos isso
 * como mais uma "origem" de rejeição, não como um CenarioSimulado - porque
 * de fato não é um cenário do MockFiscalAuthorizationProvider.
 */
export type OrigemRejeicao = "validacao_xsd" | "provedor_autorizacao";

/**
 * Uma tentativa de transmissão - espelha `protocolos_transmissao`
 * (uma linha por tentativa de envio ao ambiente simulado).
 */
export interface TentativaTransmissao {
  id: string;
  documentoId: string;
  tentativa: number;
  enviadoEm: string;
  sucesso: boolean;
  /** Código retornado nessa tentativa específica (protocolo, código de rejeição ou null se não houve retorno). */
  codigoRetorno: string | null;
  /** Descrição curta e legível do resultado dessa tentativa - nunca o XML/payload bruto. */
  resumo: string;
}

/**
 * Evento fiscal real - espelha `eventos_fiscais`. O CHECK do schema real
 * permite HOJE apenas `tipo_evento = 'cancelamento'` - por isso este union
 * tem um único valor. Qualquer outro "evento" exibido no painel (seção de
 * Eventos e Histórico) que não seja isto é uma reconstrução de marcos do
 * processamento, não um evento literalmente persistido - ver
 * `construirEventosOperacionais` em calculos.ts, que deixa essa distinção
 * explícita no campo `origem`.
 */
export type TipoEventoFiscal = "cancelamento";

export interface EventoFiscal {
  id: string;
  documentoId: string;
  tipoEvento: TipoEventoFiscal;
  detalhe: {
    protocolo: string;
    justificativa: string;
  };
  criadoEm: string;
}

export interface DocumentoFiscal {
  id: string;
  /** Identificador da solicitação original (solicitacoes_emissao.id). */
  solicitacaoId: string;
  /** Chave de idempotência enviada pelo sistema comercial de origem. */
  identificadorIdempotencia: string;
  empresaId: string;
  estabelecimentoId: string;
  sistemaComercialId: string;
  modelo: "65";
  serie: string;
  numero: number;
  ambiente: AmbienteFiscalConfig;
  status: StatusDocumentoFiscal;
  /** Preenchida assim que o XML é gerado (a chave é calculada na montagem do XML, independente de autorização). */
  chaveAcesso: string | null;
  protocolo: string | null;
  codigoRejeicao: string | null;
  motivoRejeicao: string | null;
  origemRejeicao: OrigemRejeicao | null;
  cenarioSimulado: CenarioSimulado | null;
  /** Só relevante quando status é erro_comunicacao ou situacao_desconhecida. */
  motivoErroComunicacao: string | null;
  /** Só relevante quando status é erro_comunicacao: mirror de ResultadoAutorizacao.transmissaoPotencialmenteRealizada. */
  transmissaoPotencialmenteRealizada: boolean | null;
  xmlGerado: boolean;
  xmlAssinado: boolean;
  tentativasTransmissao: number;
  solicitadoEm: string;
  atualizadoEm: string;
}

/** Ponto de corte (em dias) para preencher o indicador "aguardando há mais tempo que o esperado" - limiar administrativo de demonstração, não uma regra do motor fiscal. */
export const LIMIAR_PENDENTE_DEMORADO_HORAS = 4;
