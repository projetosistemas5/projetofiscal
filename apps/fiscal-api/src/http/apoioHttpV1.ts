/**
 * Helpers HTTP genericos da API /v1 - extraidos de rotasV1.ts (Etapa 6) para serem
 * reaproveitados tambem pelo roteador operacional (Etapa 4.2), sem duplicar a logica de
 * validacao de UUID nem a leitura de corpo JSON com limite de tamanho.
 */
import type { IncomingMessage } from "node:http";

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function idValido(v: unknown): v is string {
  return typeof v === "string" && RE_UUID.test(v);
}

/** Limite basico de tamanho de payload (Etapa 6, secao 9) - barra envios anomalos antes do parse JSON. */
export const LIMITE_BODY_BYTES = 256 * 1024;

export const CORPO_GRANDE_DEMAIS = Symbol("corpo-grande-demais");

export async function lerCorpoJsonComLimite(
  req: IncomingMessage,
  limiteBytes: number = LIMITE_BODY_BYTES,
): Promise<unknown | typeof CORPO_GRANDE_DEMAIS> {
  const pedacos: Buffer[] = [];
  let total = 0;
  for await (const pedaco of req) {
    total += (pedaco as Buffer).length;
    if (total > limiteBytes) {
      return CORPO_GRANDE_DEMAIS;
    }
    pedacos.push(pedaco as Buffer);
  }
  if (pedacos.length === 0) return {};
  const texto = Buffer.concat(pedacos).toString("utf-8");
  if (texto.trim().length === 0) return {};
  return JSON.parse(texto);
}
