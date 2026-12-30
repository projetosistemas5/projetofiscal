/**
 * Abstracao de autorizacao fiscal (Etapa 5.5). A logica de negocio (orquestracao
 * de emissao, em apps/fiscal-api) depende APENAS desta interface, nunca de uma
 * implementacao concreta - permite trocar o MockFiscalAuthorizationProvider por
 * um provider oficial de comunicacao com a SEFAZ (Etapa 6+) sem reescrever o
 * nucleo fiscal. Nenhuma implementacao oficial existe nesta etapa.
 */
import type {
  SolicitacaoAutorizacao,
  ResultadoAutorizacao,
  ConsultaSituacaoInput,
  ResultadoConsultaSituacao,
  CancelamentoInput,
  ResultadoCancelamento,
} from "./tipos.js";

export interface FiscalAuthorizationProvider {
  autorizar(input: SolicitacaoAutorizacao): Promise<ResultadoAutorizacao>;
  consultarSituacao(input: ConsultaSituacaoInput): Promise<ResultadoConsultaSituacao>;
  cancelar(input: CancelamentoInput): Promise<ResultadoCancelamento>;
}
