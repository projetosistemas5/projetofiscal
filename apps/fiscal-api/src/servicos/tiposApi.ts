import { z } from "zod";
import { EmitenteFicticioSchema, ItemFicticioSchema } from "@motor-fiscal/shared";
import type { CenarioSimulado } from "@motor-fiscal/fiscal-core";

export const CENARIOS_SIMULADOS = [
  "autorizacao",
  "rejeicao_781",
  "rejeicao_ficticia_9999",
  "timeout",
  "indisponivel",
  "resposta_invalida",
] as const satisfies readonly CenarioSimulado[];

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
