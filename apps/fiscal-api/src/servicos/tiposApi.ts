import { z } from "zod";
import { EmitenteFicticioSchema, ItemFicticioSchema } from "@motor-fiscal/shared";
import { CENARIOS_SIMULADOS } from "@motor-fiscal/fiscal-core";

export { CENARIOS_SIMULADOS };

export const SolicitacaoEmissaoSchema = z.object({
  sistemaComercialId: z.string().uuid(),
  estabelecimentoId: z.string().uuid(),
  serieId: z.string().uuid(),
  identificadorIdempotencia: z.string().min(1),
  emitente: EmitenteFicticioSchema,
  itens: z.array(ItemFicticioSchema).min(1),
  cenarioSimulado: z.enum(CENARIOS_SIMULADOS).optional(),
});
export type SolicitacaoEmissaoInput = z.infer<typeof SolicitacaoEmissaoSchema>;

export interface ResultadoEmissao {
  solicitacaoId: string;
  documentoId: string | null;
  chaveAcesso: string | null;
  status: string;
  protocolo?: string;
  codigoRejeicao?: string;
  motivoRejeicao?: string;
  motivoErroComunicacao?: string;
  reutilizadoPorIdempotencia: boolean;
}

export class ConflitoIdempotenciaError extends Error {
  constructor() {
    super(
      "Ja existe uma solicitacao com o mesmo identificador de idempotencia, " +
        "mas com payload DIFERENTE do original - reuso indevido de chave de idempotencia.",
    );
    this.name = "ConflitoIdempotenciaError";
  }
}

/**
 * Etapa 5.11 (correcao do achado critico 1 de RELATORIO_AUDITORIA_ETAPA_5_10.md):
 * lancado pelo fencing token de reivindicacao de solicitacoes orfas quando um
 * worker descobre, ao reconfirmar sua posse, que outra reivindicacao mais
 * recente ja sucedeu a dele - nunca deve prosseguir (consumir numeracao,
 * criar documento, chamar o provider) depois disso. Nunca indica corrupcao
 * de dados: e o comportamento ESPERADO de um worker que perdeu a corrida.
 */
export class ReivindicacaoPerdidaError extends Error {
  constructor(solicitacaoId: string) {
    super(
      `Reivindicacao de recuperacao da solicitacao ${solicitacaoId} foi perdida ` +
        "para outro worker (fencing token divergente) - abortando antes de consumir recursos.",
    );
    this.name = "ReivindicacaoPerdidaError";
  }
}
