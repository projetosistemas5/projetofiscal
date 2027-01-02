/**
 * Envelope JSON padrao das respostas HTTP (Etapa 5.5), compartilhado por
 * servidor.ts (rotas /simulacao/*) e rotasV1.ts (rotas /v1/*, Etapa 6) -
 * extraido para seu proprio modulo para que nenhum dos dois precise importar
 * do outro (evita import circular entre servidor.ts <-> rotasV1.ts).
 */
import type { ServerResponse } from "node:http";
import { AMBIENTE_SIMULACAO } from "../ambiente.js";

export function enviarJson(
  res: ServerResponse,
  status: number,
  corpo: unknown,
  ambiente: string = AMBIENTE_SIMULACAO,
): void {
  const texto = JSON.stringify({ ambiente, ...toObjeto(corpo) });
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(texto);
}

function toObjeto(valor: unknown): Record<string, unknown> {
  return typeof valor === "object" && valor !== null ? (valor as Record<string, unknown>) : { dado: valor };
}
