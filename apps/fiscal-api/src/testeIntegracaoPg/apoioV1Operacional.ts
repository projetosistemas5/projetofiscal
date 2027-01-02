/**
 * Helper de teste HTTP do roteador operacional (Etapa 4.2, rotasV1Operacional.ts) - mesma
 * convencao de testSupport/apoioV1.ts (servidor node:http real em porta efemera, fetch
 * nativo), mas contra PostgreSQL REAL com as migrations 0001-0010 aplicadas
 * (montarContextoCertificadosPgReal), nunca contra o schema reduzido de simulacao: as tabelas
 * de sessao de configuracao fiscal (migration 0009/0010) nao existem la (ver
 * packages/database/src/simulacao/schema.ts) - mesmo motivo pelo qual substituirCertificado/
 * cadastrarCsc tambem so sao testados aqui, nunca em apps/fiscal-api/src/test/.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID, randomBytes } from "node:crypto";
import { criarProvedorKekComChaveUnica, type ProvedorKek } from "@motor-fiscal/fiscal-core";
import type { OperacaoProtegida } from "@motor-fiscal/shared";
import type { PgLike } from "@motor-fiscal/database";
import { criarApiKey } from "../seguranca/apiKeys.js";
import { rotearV1Operacional, _resetLimitadorOperacionalParaTestes } from "../http/rotasV1Operacional.js";
import { enviarJson } from "../http/respostaJson.js";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
  type ContextoCertificadosPgReal,
} from "./apoioCertificadosPg.js";

export const PORTAL_BASE_URL = "https://portal.exemplo.com";

export interface ContextoTesteV1Operacional extends ContextoCertificadosPgReal {
  sistemaComercialId: string;
  apiKey: string;
  provedorKek: ProvedorKek;
}

async function semearSistemaComercialAutorizado(
  db: PgLike,
  empresaId: string,
  estabelecimentoId: string,
  permissoes: OperacaoProtegida[],
): Promise<string> {
  const sistemaComercialId = randomUUID();
  await db.query(
    `INSERT INTO sistemas_comerciais (id, nome, empresa_id, situacao, permissoes) VALUES ($1, 'Sistema Comercial de Teste (HTTP)', $2, 'ativo', $3::text[])`,
    [sistemaComercialId, empresaId, permissoes],
  );
  await db.query(
    `INSERT INTO autorizacoes_estabelecimento (sistema_comercial_id, estabelecimento_id, situacao) VALUES ($1, $2, 'autorizado')`,
    [sistemaComercialId, estabelecimentoId],
  );
  return sistemaComercialId;
}

/** Sobe um servidor de teste com permissoes customizadas - uso nos testes de matriz de permissao. */
export async function subirServidorDeTesteV1Operacional(
  permissoes: OperacaoProtegida[] = [
    "solicitar_configuracao_fiscal",
    "consultar_configuracoes_fiscais",
    "gerenciar_sessao_configuracao_fiscal",
  ],
): Promise<{ servidor: Server; baseUrl: string; ctx: ContextoTesteV1Operacional }> {
  _resetLimitadorOperacionalParaTestes();
  const ctx = await montarContextoCertificadosPgReal();
  const sistemaComercialId = await semearSistemaComercialAutorizado(
    ctx.db,
    ctx.seed.empresaId,
    ctx.seed.estabelecimentoId,
    permissoes,
  );
  const { chave: apiKey } = await criarApiKey(ctx.db, sistemaComercialId, "Chave de teste (HTTP operacional)");
  const provedorKek = criarProvedorKekComChaveUnica(randomBytes(32), 1);

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const partes = url.pathname.split("/").filter(Boolean);
    try {
      const tratado = await rotearV1Operacional(
        req,
        res,
        { db: ctx.db, provedorKek, portalBaseUrl: PORTAL_BASE_URL },
        req.method ?? "GET",
        partes,
        url,
      );
      if (!tratado) {
        enviarJson(res, 404, { erro: "Rota nao encontrada." }, "operacional");
      }
    } catch (erro) {
      enviarJson(res, 500, { erro: erro instanceof Error ? erro.message : String(erro) }, "operacional");
    }
  });
  await new Promise<void>((resolve) => servidor.listen(0, "127.0.0.1", resolve));
  const porta = (servidor.address() as AddressInfo).port;

  return {
    servidor,
    baseUrl: `http://127.0.0.1:${porta}`,
    ctx: { ...ctx, sistemaComercialId, apiKey, provedorKek },
  };
}

export function cabecalhoAuth(apiKey: string, idempotencyKey?: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
  };
}

export async function encerrarServidorDeTesteV1Operacional(
  servidor: Server,
  ctx: ContextoTesteV1Operacional,
): Promise<void> {
  await new Promise<void>((resolve) => servidor.close(() => resolve()));
  await encerrarContextoCertificadosPgReal(ctx);
}
