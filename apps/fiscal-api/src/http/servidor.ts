/**
 * Servidor HTTP local minimo (Etapa 5.5). Usa node:http nativo - nenhuma
 * biblioteca de roteamento nova foi adicionada (ver docs/ETAPA_5_5_SIMULACAO_FISCAL.md
 * secao 3.3). So endpoints de simulacao; nenhum deles fala com a SEFAZ.
 */
import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { z } from "zod";
import type { PgLike } from "@motor-fiscal/database";
import type { FiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { consultarSituacaoPorChave } from "../servicos/consulta.js";
import {
  cancelarDocumentoSimulado,
  DocumentoNaoAutorizadoError,
} from "../servicos/cancelamento.js";
import { processarUmItemDaFila } from "../servicos/fila.js";
import { ConflitoIdempotenciaError } from "../servicos/tiposApi.js";
import { AMBIENTE_PERMITIDO } from "../ambiente.js";

export interface ContextoServidor {
  db: PgLike;
  provider: FiscalAuthorizationProvider;
}

function enviarJson(res: ServerResponse, status: number, corpo: unknown): void {
  const texto = JSON.stringify({ ambiente: AMBIENTE_PERMITIDO, ...toObjeto(corpo) });
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(texto);
}

function toObjeto(valor: unknown): Record<string, unknown> {
  return typeof valor === "object" && valor !== null ? (valor as Record<string, unknown>) : { dado: valor };
}

async function lerCorpoJson(req: IncomingMessage): Promise<unknown> {
  const pedacos: Buffer[] = [];
  for await (const pedaco of req) {
    pedacos.push(pedaco as Buffer);
  }
  if (pedacos.length === 0) return {};
  const texto = Buffer.concat(pedacos).toString("utf-8");
  if (texto.trim().length === 0) return {};
  return JSON.parse(texto);
}

export function criarServidor(ctx: ContextoServidor): Server {
  return createServer(async (req, res) => {
    try {
      await rotear(req, res, ctx);
    } catch (erro) {
      tratarErro(res, erro);
    }
  });
}

async function rotear(req: IncomingMessage, res: ServerResponse, ctx: ContextoServidor): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const metodo = req.method ?? "GET";
  const partes = url.pathname.split("/").filter(Boolean);

  if (metodo === "GET" && partes.length === 1 && partes[0] === "saude") {
    enviarJson(res, 200, { ok: true });
    return;
  }

  if (metodo === "POST" && partes.length === 2 && partes[0] === "simulacao" && partes[1] === "emissao") {
    const corpo = await lerCorpoJson(req);
    const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, corpo);
    enviarJson(res, 201, resultado);
    return;
  }

  if (
    metodo === "GET" &&
    partes.length === 3 &&
    partes[0] === "simulacao" &&
    partes[1] === "documentos"
  ) {
    const chaveAcesso = decodeURIComponent(partes[2]);
    const situacao = await consultarSituacaoPorChave(ctx.db, chaveAcesso);
    enviarJson(res, situacao.encontrado ? 200 : 404, situacao);
    return;
  }

  if (
    metodo === "POST" &&
    partes.length === 4 &&
    partes[0] === "simulacao" &&
    partes[1] === "documentos" &&
    partes[3] === "cancelamento"
  ) {
    const chaveAcesso = decodeURIComponent(partes[2]);
    const corpo = await lerCorpoJson(req);
    const resultado = await cancelarDocumentoSimulado(ctx.db, ctx.provider, chaveAcesso, corpo);
    enviarJson(res, resultado.encontrado ? 200 : 404, resultado);
    return;
  }

  if (
    metodo === "POST" &&
    partes.length === 3 &&
    partes[0] === "simulacao" &&
    partes[1] === "fila" &&
    partes[2] === "processar-um"
  ) {
    const resultado = await processarUmItemDaFila(ctx.db, ctx.provider);
    enviarJson(res, 200, { resultado });
    return;
  }

  enviarJson(res, 404, { erro: "Rota nao encontrada." });
}

function tratarErro(res: ServerResponse, erro: unknown): void {
  if (erro instanceof z.ZodError) {
    enviarJson(res, 400, { erro: "Validacao falhou.", detalhes: erro.issues });
    return;
  }
  if (erro instanceof ConflitoIdempotenciaError) {
    enviarJson(res, 409, { erro: erro.message });
    return;
  }
  if (erro instanceof DocumentoNaoAutorizadoError) {
    enviarJson(res, 409, { erro: erro.message });
    return;
  }
  console.error("[fiscal-api] erro nao tratado:", erro);
  enviarJson(res, 500, { erro: "Erro interno do simulador." });
}
