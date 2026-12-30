import { z } from "zod";
import type { PgLike } from "@motor-fiscal/database";
import type { FiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";

export const CancelamentoSchema = z.object({
  justificativa: z.string().min(15).max(255),
  cenarioSimulado: z.enum(["timeout", "indisponivel"]).optional(),
});
export type CancelamentoInputApi = z.infer<typeof CancelamentoSchema>;

export interface ResultadoCancelamentoApi {
  encontrado: boolean;
  status?: string;
  protocoloCancelamento?: string;
  codigoRejeicao?: string;
  motivoRejeicao?: string;
  motivoErroComunicacao?: string;
}

export class DocumentoNaoAutorizadoError extends Error {
  constructor() {
    super("So e possivel cancelar um documento com status 'autorizado'.");
    this.name = "DocumentoNaoAutorizadoError";
  }
}

export async function cancelarDocumentoSimulado(
  db: PgLike,
  provider: FiscalAuthorizationProvider,
  chaveAcesso: string,
  entrada: unknown,
): Promise<ResultadoCancelamentoApi> {
  const input = CancelamentoSchema.parse(entrada);

  const r = await db.query<{ id: string; status: string; protocolo: string | null }>(
    `SELECT id, status, protocolo FROM documentos_fiscais WHERE chave_acesso = $1`,
    [chaveAcesso],
  );
  const doc = r.rows[0];
  if (!doc) {
    return { encontrado: false };
  }
  if (doc.status !== "autorizado" || !doc.protocolo) {
    throw new DocumentoNaoAutorizadoError();
  }

  const resultado = await provider.cancelar({
    chaveAcesso,
    protocoloAutorizacao: doc.protocolo,
    justificativa: input.justificativa,
    cenarioSimulado: input.cenarioSimulado,
  });

  if (resultado.tipo === "cancelado") {
    await db.query(
      `UPDATE documentos_fiscais SET status = 'cancelado', atualizado_em = now() WHERE id = $1`,
      [doc.id],
    );
    await db.query(
      `INSERT INTO eventos_fiscais (documento_id, tipo_evento, detalhe)
       VALUES ($1, 'cancelamento', $2::jsonb)`,
      [doc.id, JSON.stringify({ justificativa: input.justificativa, protocolo: resultado.protocolo })],
    );
    return { encontrado: true, status: "cancelado", protocoloCancelamento: resultado.protocolo };
  }

  if (resultado.tipo === "rejeitado") {
    return {
      encontrado: true,
      status: doc.status,
      codigoRejeicao: resultado.codigo,
      motivoRejeicao: resultado.motivo,
    };
  }

  return { encontrado: true, status: doc.status, motivoErroComunicacao: resultado.motivo };
}
