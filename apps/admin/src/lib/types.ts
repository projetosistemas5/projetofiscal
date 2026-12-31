/**
 * Vocabulario de status de documentos fiscais - espelha exatamente os
 * valores ja estabelecidos pelo backend (ver CHECK de `documentos_fiscais`
 * em packages/database/src/simulacao/schema.ts), nunca inventado aqui. Esta
 * etapa so usa esse vocabulario para rotular dados ficticios de
 * demonstracao - nenhuma regra fiscal nova e definida no frontend.
 */
export type StatusDocumentoFiscal =
  | "pendente_retorno"
  | "autorizado"
  | "rejeitado"
  | "cancelado"
  | "erro_comunicacao"
  | "situacao_desconhecida";

export interface EmissaoResumo {
  id: string;
  chaveAcesso: string;
  estabelecimento: string;
  status: StatusDocumentoFiscal;
  valor: number;
  emitidoEm: string;
}

export interface RejeicaoResumo {
  id: string;
  chaveAcesso: string;
  estabelecimento: string;
  codigo: string;
  motivo: string;
  ocorridoEm: string;
}

export interface PontoSerieEmissoes {
  data: string;
  autorizados: number;
  rejeitados: number;
  erros: number;
}

export interface DistribuicaoStatus {
  status: StatusDocumentoFiscal;
  total: number;
}

export interface IndicadorSaude {
  label: string;
  estado: "operacional" | "atencao" | "indisponivel";
  detalhe: string;
}

export interface DashboardResumo {
  totalEmpresas: number;
  totalEstabelecimentos: number;
  documentosNoMes: number;
  autorizados: number;
  rejeitados: number;
  pendentes: number;
  taxaSucesso: number;
  serieEmissoes: PontoSerieEmissoes[];
  distribuicaoStatus: DistribuicaoStatus[];
  ultimasEmissoes: EmissaoResumo[];
  rejeicoesRecentes: RejeicaoResumo[];
  indicadoresSaude: IndicadorSaude[];
}
