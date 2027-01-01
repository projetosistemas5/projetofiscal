/**
 * Extracao e autenticacao do cabecalho `Authorization: Bearer <API Key>`
 * (Etapa 6, secao 3). So usado pelas rotas /v1 - nunca pelas rotas de
 * simulacao antigas (/simulacao/*), que continuam sem autenticacao (Etapa 5.5).
 */
import type { IncomingMessage } from "node:http";
import type { PgLike } from "@motor-fiscal/database";
import { autenticarApiKey, type ResultadoAutenticacao } from "../seguranca/apiKeys.js";

function extrairBearerToken(req: IncomingMessage): string | null {
  const cabecalho = req.headers.authorization;
  if (!cabecalho || typeof cabecalho !== "string") return null;
  const partes = cabecalho.split(" ");
  if (partes.length !== 2 || partes[0] !== "Bearer" || partes[1].trim().length === 0) return null;
  return partes[1].trim();
}

export async function autenticarRequisicaoV1(req: IncomingMessage, db: PgLike): Promise<ResultadoAutenticacao> {
  const token = extrairBearerToken(req);
  if (!token) {
    const temCabecalho = typeof req.headers.authorization === "string";
    return { sucesso: false, motivo: temCabecalho ? "formato_invalido" : "cabecalho_ausente" };
  }
  return autenticarApiKey(db, token);
}
