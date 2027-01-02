/**
 * Helper de teste HTTP do roteador do portal (Etapa 4.3.1, rotasPortal.ts) - mesma convencao de
 * apoioV1Operacional.ts (servidor node:http real em porta efemera, fetch nativo), contra
 * PostgreSQL REAL com as migrations 0001-0011 aplicadas (montarContextoCertificadosPgReal).
 *
 * Diferente do /v1 (autenticado por API Key, sistema comercial ja cadastrado), o portal e
 * anonimo ate a confirmacao do OTP - por isso o seed aqui so precisa de uma sessao de
 * configuracao fiscal ja existente (inserida diretamente, sem passar pela API /v1) com um
 * token bruto CONHECIDO pelo teste.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes, randomUUID } from "node:crypto";
import type { PgLike } from "@motor-fiscal/database";
import { criarProvedorKekComChaveUnica, type ProvedorKek } from "@motor-fiscal/fiscal-core";
import { hashSegredo, gerarSegredoSeguro } from "../seguranca/segredosSeguros.js";
import { criarProvedorOtpHmacComSegredoUnico, type ProvedorOtpHmac } from "../seguranca/otpHmac.js";
import { criarEnviadorDeEmailSimulado, type EnviadorDeEmailSimulado } from "../servicos/emailPortal.js";
import { ArmazenamentoCertificadosMemoria, type ArmazenamentoCertificados } from "../servicos/armazenamentoCertificados.js";
import { rotearPortal, _resetLimitadorPortalParaTestes, type ContextoServidorPortal } from "../http/rotasPortal.js";
import { enviarJson } from "../http/respostaJson.js";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
  type ContextoCertificadosPgReal,
} from "./apoioCertificadosPg.js";

export const ORIGEM_PORTAL_TESTE = "https://portal.teste.exemplo.com";

export interface ContextoTestePortal extends ContextoCertificadosPgReal {
  provedorOtpHmac: ProvedorOtpHmac;
  enviadorEmail: EnviadorDeEmailSimulado;
  provedorKek: ProvedorKek;
  armazenamentoCertificados: ArmazenamentoCertificados;
}

export interface SessaoSemeadaPortal {
  sessaoId: string;
  tokenBruto: string;
}

/**
 * Insere uma sessao de configuracao fiscal diretamente (sem passar pela API /v1) - so o
 * necessario para os testes de autenticacao do portal: um token bruto CONHECIDO, vinculado a
 * um estabelecimento que ja tem e-mail cadastrado (o trigger da migration 0009 recalcula
 * email_destino a partir dele).
 */
export async function semearSessaoConfiguracao(
  db: PgLike,
  empresaId: string,
  estabelecimentoId: string,
  opcoes: { ambiente?: "homologacao" | "producao"; validadeHoras?: number } = {},
): Promise<SessaoSemeadaPortal> {
  // criado_por_tipo='sistema_comercial' exige um sistema_comercial_id valido (FK) - um registro
  // minimo, sem nenhuma permissao concedida (nao testa autorizacao /v1 aqui), so para satisfazer
  // a constraint de criador consistente da migration 0009.
  const sistemaComercialId = randomUUID();
  await db.query(
    `INSERT INTO sistemas_comerciais (id, nome, empresa_id, situacao, permissoes) VALUES ($1, 'Sistema Fict. Teste Portal', $2, 'ativo', '{}'::text[])`,
    [sistemaComercialId, empresaId],
  );

  const sessaoId = randomUUID();
  const tokenBruto = gerarSegredoSeguro("mf_cfg_teste_");
  const tokenHash = hashSegredo(tokenBruto);
  const validadeHoras = opcoes.validadeHoras ?? 48;
  await db.query(
    `INSERT INTO sessoes_configuracao_fiscal (
       id, estabelecimento_id, ambiente, token_hash, criado_por_tipo, criado_por_sistema_comercial_id, expira_em
     ) VALUES ($1, $2, $3, $4, 'sistema_comercial', $5, now() + interval '${validadeHoras} hours')`,
    [sessaoId, estabelecimentoId, opcoes.ambiente ?? "homologacao", tokenHash, sistemaComercialId],
  );
  return { sessaoId, tokenBruto };
}

export async function subirServidorDeTestePortal(opcoes: {
  /** Injetavel em teste - ex.: simular falha de Storage sem depender de rede/Supabase real. */
  armazenamentoCertificados?: ArmazenamentoCertificados;
} = {}): Promise<{
  servidor: Server;
  baseUrl: string;
  ctx: ContextoTestePortal;
}> {
  _resetLimitadorPortalParaTestes();
  const ctx = await montarContextoCertificadosPgReal();
  const provedorOtpHmac = criarProvedorOtpHmacComSegredoUnico(randomBytes(32), 1);
  const enviadorEmail = criarEnviadorDeEmailSimulado();
  const provedorKek = criarProvedorKekComChaveUnica(randomBytes(32), 1);
  const armazenamentoCertificados = opcoes.armazenamentoCertificados ?? new ArmazenamentoCertificadosMemoria();

  const contextoPortal: ContextoServidorPortal = {
    db: ctx.db,
    provedorOtpHmac,
    enviadorEmail,
    provedorKek,
    armazenamentoCertificados,
    origensPermitidas: [ORIGEM_PORTAL_TESTE],
  };

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const partes = url.pathname.split("/").filter(Boolean);
    try {
      const tratado = await rotearPortal(req, res, contextoPortal, req.method ?? "GET", partes);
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
    ctx: { ...ctx, provedorOtpHmac, enviadorEmail, provedorKek, armazenamentoCertificados },
  };
}

export interface SessaoAutenticadaPortal {
  sessaoId: string;
  cookieSessao: string;
  cookieCsrf: string;
}

/**
 * Executa o fluxo completo (solicitar -> extrair codigo do e-mail simulado -> confirmar) e
 * devolve os dois cookies ja emitidos - usado por todo teste da Etapa 4.3.2 que precisa de uma
 * sessao de trabalho JA AUTENTICADA, sem repetir o fluxo de OTP em cada teste.
 */
export async function autenticarSessaoCompletaPortal(
  baseUrl: string,
  ctx: ContextoTestePortal,
  sessaoSemeada: SessaoSemeadaPortal,
): Promise<SessaoAutenticadaPortal> {
  await fetch(`${baseUrl}/portal/sessoes/${sessaoSemeada.tokenBruto}/verificacao`, {
    method: "POST",
    headers: { Origin: ORIGEM_PORTAL_TESTE },
  });
  const mensagens = ctx.enviadorEmail.mensagensEnviadas;
  const ultima = mensagens[mensagens.length - 1];
  const m = ultima.corpo.match(/codigo de verificacao e: (\d{6})/);
  if (!m) throw new Error("corpo do e-mail simulado deveria conter o codigo");
  const codigo = m[1];

  const resp = await fetch(`${baseUrl}/portal/sessoes/${sessaoSemeada.tokenBruto}/verificacao/confirmacao`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGEM_PORTAL_TESTE },
    body: JSON.stringify({ codigo }),
  });
  if (resp.status !== 200) {
    throw new Error(`falha ao autenticar sessao de teste (status ${resp.status}): ${await resp.text()}`);
  }
  const setCookie = resp.headers.getSetCookie();
  const linhaSessao = setCookie.find((c) => c.startsWith("mf_portal_sessao="));
  const linhaCsrf = setCookie.find((c) => c.startsWith("mf_portal_csrf="));
  if (!linhaSessao || !linhaCsrf) throw new Error("cookies de sessao/CSRF deveriam ter sido emitidos");

  return {
    sessaoId: sessaoSemeada.sessaoId,
    cookieSessao: linhaSessao.split(";")[0].split("=")[1],
    cookieCsrf: linhaCsrf.split(";")[0].split("=")[1],
  };
}

/** Cabecalhos prontos (Cookie + Origin + X-CSRF-Token) para uma chamada autenticada de teste. */
export function cabecalhosAutenticadosPortal(sessao: SessaoAutenticadaPortal): Record<string, string> {
  return {
    Cookie: `mf_portal_sessao=${sessao.cookieSessao}; mf_portal_csrf=${sessao.cookieCsrf}`,
    Origin: ORIGEM_PORTAL_TESTE,
    "X-CSRF-Token": sessao.cookieCsrf,
  };
}

export async function encerrarServidorDeTestePortal(servidor: Server, ctx: ContextoTestePortal): Promise<void> {
  await new Promise<void>((resolve) => servidor.close(() => resolve()));
  await encerrarContextoCertificadosPgReal(ctx);
}
