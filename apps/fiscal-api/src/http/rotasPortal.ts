/**
 * Rotas do portal de configuracao fiscal por link seguro (Etapa 4.3.1) - autenticacao em duas
 * etapas (token do link -> OTP -> token de trabalho). Fisicamente parte do runtime
 * OPERACIONAL (mesmo processo de rotasV1Operacional.ts), mas um roteador PROPRIO: a
 * autenticacao aqui nunca usa API Key - e anonima ate a confirmacao do OTP, depois autenticada
 * por cookie. `apps/portal` (a interface visual) ainda nao existe - estas rotas sao so o
 * backend que ela vai consumir.
 *
 * CORS/Origin/CSRF (requisitos aprovados da Etapa 4.3.1):
 * - Origem do portal configuravel por variavel de ambiente (PORTAL_CORS_ORIGENS_PERMITIDAS),
 *   nunca fixada em codigo. Lista explicita, nunca curinga.
 * - `Access-Control-Allow-Origin` e sempre um valor exato da lista, nunca "*" - e so enviado
 *   quando a origem da requisicao esta na lista (nunca refletido sem checagem).
 * - Toda operacao de ALTERACAO DE ESTADO (os dois POSTs abaixo) exige o cabecalho `Origin`
 *   presente e autorizado - requisicao sem Origin ou com Origin fora da lista e recusada com
 *   403, mesmo que o restante da chamada seja valido.
 * - GET /portal/sessoes/atual NAO altera estado (so le, via revalidacao no banco) - nao exige
 *   o mesmo bloqueio de Origin nem o token CSRF (protecao CSRF existe para acoes que um
 *   atacante poderia DISPARAR as escondidas usando credenciais ambientais da vitima; uma
 *   leitura pura nao da a um atacante nada que ele ja nao tivesse, e o proprio CORS - reforcado
 *   pelo navegador - ja impede que um site nao autorizado LEIA a resposta).
 * - Cookie de sessao de trabalho: HttpOnly, Secure, SameSite=Lax, host-only (sem atributo
 *   Domain - decisao aprovada, ver relatorio da Etapa 4.3.1), Path restrito a /portal.
 * - Token CSRF de double-submit: emitido num SEGUNDO cookie (NAO HttpOnly, para o JavaScript
 *   do portal poder le-lo) no momento da confirmacao do OTP - junto com o cookie de sessao.
 *   Nenhum endpoint de ALTERACAO DE ESTADO desta etapa (4.3.1) e autenticado por cookie (os
 *   dois POSTs usam so o token do link, antes de qualquer cookie existir) - por isso o
 *   double-submit ainda nao tem nenhuma chamada para proteger NESTA etapa; a infraestrutura
 *   (emissao do cookie + `validarCsrfOuRecusar` abaixo) fica pronta para os endpoints que
 *   alteram estado autenticados por cookie da Etapa 4.3.2 (upload de certificado, cadastro de
 *   CSC, serie/numeracao).
 *
 * O token do link nunca aparece em log nem em corpo de resposta (so no proprio caminho da
 * URL, que o chamador controla - a limpeza do historico do navegador e responsabilidade da
 * etapa de interface, ja acordado). O token de trabalho bruto so aparece no cabecalho
 * `Set-Cookie` - nunca no corpo JSON da resposta.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { PgLike } from "@motor-fiscal/database";
import type { ProvedorKek } from "@motor-fiscal/fiscal-core";
import {
  PfxInvalidoError,
  SenhaCertificadoIncorretaError,
  CertificadoForaDaValidadeError,
  CnpjNaoIdentificadoNoCertificadoError,
  CnpjCertificadoIncompativelError,
  CnpjCertificadoAmbiguoError,
  CertificadoSemCapacidadeAssinaturaError,
} from "@motor-fiscal/fiscal-core";
import type { ProvedorOtpHmac } from "../seguranca/otpHmac.js";
import { gerarSegredoSeguro } from "../seguranca/segredosSeguros.js";
import { enviarJson as enviarRespostaV1 } from "./respostaJson.js";
import { AMBIENTE_OPERACIONAL } from "../ambiente.js";
import { lerCorpoJsonComLimite, CORPO_GRANDE_DEMAIS, idValido } from "./apoioHttpV1.js";
import { criarLimitador } from "./limitadorRequisicoes.js";
import {
  solicitarOtp,
  confirmarOtp,
  autenticarSessaoTrabalho,
  TokenSessaoInvalidoError,
  OtpNaoSolicitadoError,
  OtpExpiradoError,
  OtpIncorretoError,
  OtpTentativasEsgotadasError,
  OtpReenvioLimiteError,
  OtpReenvioMuitoRapidoError,
  TokenTrabalhoInvalidoError,
} from "../servicos/autenticacaoPortal.js";
import type { EnviadorDeEmail } from "../servicos/emailPortal.js";
import type { ArmazenamentoCertificados } from "../servicos/armazenamentoCertificados.js";
import { FalhaArmazenamentoSupabaseError } from "../servicos/armazenamentoCertificados.js";
import { OrfaoDeArmazenamentoError } from "../servicos/certificados.js";
import { LimiteCscAtivosError, CscNaoEncontradoError } from "../servicos/csc.js";
import {
  consultarConfiguracaoPortal,
  enviarCertificadoPortal,
  cadastrarCscPortal,
  revogarCscPortal,
  concluirConfiguracaoPortal,
  SessaoNaoEmAndamentoError,
  CertificadoEntradaInvalidaError,
  CscEntradaInvalidaError,
  PendenciasNaoResolvidasError,
  LIMITE_CORPO_CERTIFICADO_BYTES,
} from "../servicos/configuracaoPortal.js";

export interface ContextoServidorPortal {
  db: PgLike;
  provedorOtpHmac: ProvedorOtpHmac;
  enviadorEmail: EnviadorDeEmail;
  provedorKek: ProvedorKek;
  armazenamentoCertificados: ArmazenamentoCertificados;
  /** Lista EXATA de origens autorizadas (ex.: "https://portal.motorfiscal.com.br") - nunca "*". */
  origensPermitidas: string[];
}

const NOME_COOKIE_SESSAO = "mf_portal_sessao";
const NOME_COOKIE_CSRF = "mf_portal_csrf";
const PATH_COOKIE = "/portal";

// Instancia PROPRIA (nunca compartilhada com rotasV1.ts/rotasV1Operacional.ts) - atores bem
// diferentes (sistema comercial autenticado por API Key vs. navegador anonimo/por cookie).
const limitadorPortal = criarLimitador();
const LIMITE_POR_IP = 60;
const JANELA_MS = 60_000;

export function _resetLimitadorPortalParaTestes(): void {
  limitadorPortal.resetar();
}

function enviar(res: ServerResponse, status: number, corpo: unknown): void {
  // Nenhuma resposta do portal (sessao, OTP, certificado, CSC) pode ser cacheada em NENHUMA
  // camada (navegador, Vercel Rewrite, qualquer CDN intermediaria) - todas carregam dado
  // fiscal/de autenticacao especifico da sessao do chamador. `res.setHeader` antes do
  // `writeHead` interno de `enviarRespostaV1`: o Node faz merge, nunca descarta este cabecalho.
  res.setHeader("Cache-Control", "no-store");
  enviarRespostaV1(res, status, corpo, AMBIENTE_OPERACIONAL);
}

function lerCookies(req: IncomingMessage): Record<string, string> {
  const cabecalho = req.headers.cookie;
  if (!cabecalho || typeof cabecalho !== "string") return {};
  const resultado: Record<string, string> = {};
  for (const par of cabecalho.split(";")) {
    const indice = par.indexOf("=");
    if (indice === -1) continue;
    const nome = par.slice(0, indice).trim();
    const valor = par.slice(indice + 1).trim();
    if (nome) {
      try {
        resultado[nome] = decodeURIComponent(valor);
      } catch {
        resultado[nome] = valor;
      }
    }
  }
  return resultado;
}

/** Monta os atributos comuns de um cookie do portal - nunca inclui `Domain` (host-only, decisao aprovada). */
function atributosCookie(httpOnly: boolean, expiraEmIso: string): string {
  const maxIdadeSegundos = Math.max(0, Math.floor((new Date(expiraEmIso).getTime() - Date.now()) / 1000));
  const partes = [`Path=${PATH_COOKIE}`, `Max-Age=${maxIdadeSegundos}`, "Secure", "SameSite=Lax"];
  if (httpOnly) partes.push("HttpOnly");
  return partes.join("; ");
}

/**
 * CORS: responde o preflight (OPTIONS) diretamente e encerra a requisicao; para as demais,
 * so anexa os cabecalhos de CORS quando a origem esta na lista (nunca reflete as cegas, nunca
 * usa "*"). Retorna true quando a requisicao ja foi totalmente tratada (preflight).
 */
function aplicarCorsOuResponderPreflight(req: IncomingMessage, res: ServerResponse, origensPermitidas: string[]): boolean {
  const origem = req.headers.origin;
  const autorizada = typeof origem === "string" && origensPermitidas.includes(origem);

  if (req.method === "OPTIONS") {
    if (autorizada) {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": origem as string,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
        "Access-Control-Max-Age": "600",
        "Cache-Control": "no-store",
        Vary: "Origin",
      });
    } else {
      res.writeHead(403, { "Cache-Control": "no-store", Vary: "Origin" });
    }
    res.end();
    return true;
  }

  if (autorizada) {
    res.setHeader("Access-Control-Allow-Origin", origem as string);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  return false;
}

/** Exigido em toda operacao de ALTERACAO DE ESTADO - nunca aceita ausencia de Origin como "confia por omissao". */
function origemAutorizadaOuRecusar(req: IncomingMessage, res: ServerResponse, origensPermitidas: string[]): boolean {
  const origem = req.headers.origin;
  if (typeof origem !== "string" || !origensPermitidas.includes(origem)) {
    enviar(res, 403, { erro: "Origem não autorizada." });
    return false;
  }
  return true;
}

/**
 * Double-submit CSRF: o valor do cookie (nao HttpOnly) precisa ser ecoado pelo chamador no
 * cabecalho `X-CSRF-Token`. Pronta para uso pelos endpoints autenticados por cookie que
 * alteram estado (Etapa 4.3.2) - nenhum endpoint desta etapa (4.3.1) a exige, ver docstring
 * do modulo.
 */
export function validarCsrfOuRecusar(req: IncomingMessage, res: ServerResponse): boolean {
  const cookies = lerCookies(req);
  const cookieCsrf = cookies[NOME_COOKIE_CSRF];
  const cabecalhoCsrf = req.headers["x-csrf-token"];
  const valorCabecalho = Array.isArray(cabecalhoCsrf) ? cabecalhoCsrf[0] : cabecalhoCsrf;
  if (!cookieCsrf || !valorCabecalho || cookieCsrf !== valorCabecalho) {
    enviar(res, 403, { erro: "Token CSRF ausente ou inválido." });
    return false;
  }
  return true;
}

/** Cookie -> sessao de trabalho revalidada no banco - usado por todo endpoint autenticado do portal. */
async function autenticarPortal(req: IncomingMessage, ctx: ContextoServidorPortal) {
  const cookies = lerCookies(req);
  return autenticarSessaoTrabalho(ctx.db, cookies[NOME_COOKIE_SESSAO]);
}

function tratarErroConhecidoPortal(res: ServerResponse, erro: unknown): boolean {
  if (erro instanceof TokenSessaoInvalidoError) {
    enviar(res, 404, { erro: erro.message });
    return true;
  }
  if (erro instanceof OtpNaoSolicitadoError || erro instanceof OtpExpiradoError || erro instanceof OtpIncorretoError) {
    enviar(res, 400, { erro: erro.message });
    return true;
  }
  if (erro instanceof OtpTentativasEsgotadasError || erro instanceof OtpReenvioLimiteError) {
    enviar(res, 429, { erro: erro.message });
    return true;
  }
  if (erro instanceof OtpReenvioMuitoRapidoError) {
    res.setHeader("Retry-After", Math.ceil(erro.aguardarMs / 1000).toString());
    enviar(res, 429, { erro: erro.message });
    return true;
  }
  if (erro instanceof TokenTrabalhoInvalidoError) {
    enviar(res, 401, { erro: erro.message });
    return true;
  }
  if (erro instanceof SessaoNaoEmAndamentoError) {
    enviar(res, 409, { erro: erro.message });
    return true;
  }
  if (erro instanceof CertificadoEntradaInvalidaError || erro instanceof CscEntradaInvalidaError) {
    enviar(res, 400, { erro: erro.message });
    return true;
  }
  if (erro instanceof PendenciasNaoResolvidasError) {
    enviar(res, 409, { erro: erro.message, pendencias: erro.pendencias });
    return true;
  }
  if (erro instanceof LimiteCscAtivosError) {
    enviar(res, 409, { erro: erro.message });
    return true;
  }
  if (erro instanceof CscNaoEncontradoError) {
    enviar(res, 404, { erro: "CSC não encontrado." }); // nunca ecoa o id recebido - mesma resposta p/ "nao existe" e "de outro estabelecimento"
    return true;
  }
  if (
    erro instanceof PfxInvalidoError ||
    erro instanceof SenhaCertificadoIncorretaError ||
    erro instanceof CertificadoForaDaValidadeError ||
    erro instanceof CnpjNaoIdentificadoNoCertificadoError ||
    erro instanceof CnpjCertificadoIncompativelError ||
    erro instanceof CnpjCertificadoAmbiguoError ||
    erro instanceof CertificadoSemCapacidadeAssinaturaError
  ) {
    enviar(res, 400, { erro: erro.message });
    return true;
  }
  if (erro instanceof OrfaoDeArmazenamentoError || erro instanceof FalhaArmazenamentoSupabaseError) {
    // Nunca expõe caminho de Storage/detalhe interno ao cliente - só no log do servidor (nunca
    // inclui PFX/senha, que nunca chegam a este objeto de erro).
    console.error("[portal] falha de armazenamento de certificado:", erro.message);
    enviar(res, 500, { erro: "Falha ao processar o certificado. Tente novamente em instantes." });
    return true;
  }
  return false;
}

export async function rotearPortal(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ContextoServidorPortal,
  metodo: string,
  partes: string[],
): Promise<boolean> {
  if (aplicarCorsOuResponderPreflight(req, res, ctx.origensPermitidas)) {
    return true;
  }

  const ip = req.socket.remoteAddress ?? "desconhecido";
  if (!limitadorPortal.permitir(`ip:${ip}`, LIMITE_POR_IP, JANELA_MS)) {
    enviar(res, 429, { erro: "Muitas requisições - tente novamente em instantes." });
    return true;
  }

  try {
    // POST /portal/sessoes/:token/verificacao
    if (metodo === "POST" && partes.length === 4 && partes[1] === "sessoes" && partes[3] === "verificacao") {
      if (!origemAutorizadaOuRecusar(req, res, ctx.origensPermitidas)) return true;
      const tokenBruto = partes[2];
      const resultado = await solicitarOtp(ctx.db, ctx.provedorOtpHmac, ctx.enviadorEmail, tokenBruto);
      enviar(res, 202, {
        sessaoId: resultado.sessaoId,
        emailMascarado: resultado.emailMascarado,
        expiraEm: resultado.expiraEm,
      });
      return true;
    }

    // POST /portal/sessoes/:token/verificacao/confirmacao
    if (
      metodo === "POST" &&
      partes.length === 5 &&
      partes[1] === "sessoes" &&
      partes[3] === "verificacao" &&
      partes[4] === "confirmacao"
    ) {
      if (!origemAutorizadaOuRecusar(req, res, ctx.origensPermitidas)) return true;
      const tokenBruto = partes[2];
      const corpo = await lerCorpoJsonComLimite(req);
      if (corpo === CORPO_GRANDE_DEMAIS) {
        enviar(res, 413, { erro: "Corpo da requisição muito grande." });
        return true;
      }
      const codigo = (corpo as { codigo?: unknown } | null)?.codigo;
      const resultado = await confirmarOtp(ctx.db, ctx.provedorOtpHmac, tokenBruto, codigo);

      const tokenCsrf = gerarSegredoSeguro("", 16); // 128 bits, valor opaco de double-submit (nunca HttpOnly)
      res.setHeader("Set-Cookie", [
        `${NOME_COOKIE_SESSAO}=${resultado.tokenTrabalho}; ${atributosCookie(true, resultado.expiraEm)}`,
        `${NOME_COOKIE_CSRF}=${tokenCsrf}; ${atributosCookie(false, resultado.expiraEm)}`,
      ]);
      enviar(res, 200, {
        sessaoId: resultado.sessaoId,
        estabelecimentoId: resultado.estabelecimentoId,
        ambiente: resultado.ambiente,
        expiraEm: resultado.expiraEm,
      });
      return true;
    }

    // GET /portal/sessoes/atual
    if (metodo === "GET" && partes.length === 3 && partes[1] === "sessoes" && partes[2] === "atual") {
      const sessao = await autenticarPortal(req, ctx);
      enviar(res, 200, sessao);
      return true;
    }

    // GET /portal/configuracao - pendencias/metadados (Etapa 4.3.2). So leitura - mesma isencao
    // de Origin/CSRF de GET /sessoes/atual (ver docstring do modulo).
    if (metodo === "GET" && partes.length === 2 && partes[1] === "configuracao") {
      const sessao = await autenticarPortal(req, ctx);
      const situacao = await consultarConfiguracaoPortal(ctx.db, sessao);
      enviar(res, 200, situacao);
      return true;
    }

    // POST /portal/certificado - primeiro endpoint de ALTERACAO DE ESTADO autenticado por
    // cookie desta etapa: exige Origin autorizado, CSRF double-submit E sessao de trabalho
    // valida (nesta ordem - barato antes de caro, nunca confia em nenhum sozinho).
    if (metodo === "POST" && partes.length === 2 && partes[1] === "certificado") {
      if (!origemAutorizadaOuRecusar(req, res, ctx.origensPermitidas)) return true;
      if (!validarCsrfOuRecusar(req, res)) return true;
      const sessao = await autenticarPortal(req, ctx);
      const corpo = await lerCorpoJsonComLimite(req, LIMITE_CORPO_CERTIFICADO_BYTES);
      if (corpo === CORPO_GRANDE_DEMAIS) {
        enviar(res, 413, { erro: "Corpo da requisição muito grande." });
        return true;
      }
      const { pfxBase64, senha } = (corpo ?? {}) as { pfxBase64?: unknown; senha?: unknown };
      const resumo = await enviarCertificadoPortal(ctx.db, ctx.armazenamentoCertificados, ctx.provedorKek, sessao, {
        pfxBase64,
        senha,
      });
      enviar(res, 200, resumo);
      return true;
    }

    // POST /portal/csc
    if (metodo === "POST" && partes.length === 2 && partes[1] === "csc") {
      if (!origemAutorizadaOuRecusar(req, res, ctx.origensPermitidas)) return true;
      if (!validarCsrfOuRecusar(req, res)) return true;
      const sessao = await autenticarPortal(req, ctx);
      const corpo = await lerCorpoJsonComLimite(req);
      if (corpo === CORPO_GRANDE_DEMAIS) {
        enviar(res, 413, { erro: "Corpo da requisição muito grande." });
        return true;
      }
      const { identificadorCsc, csc } = (corpo ?? {}) as { identificadorCsc?: unknown; csc?: unknown };
      const resumo = await cadastrarCscPortal(ctx.db, ctx.provedorKek, sessao, { identificadorCsc, csc });
      enviar(res, 201, resumo);
      return true;
    }

    // POST /portal/csc/:id/revogacao
    if (metodo === "POST" && partes.length === 4 && partes[1] === "csc" && partes[3] === "revogacao") {
      if (!origemAutorizadaOuRecusar(req, res, ctx.origensPermitidas)) return true;
      if (!validarCsrfOuRecusar(req, res)) return true;
      const sessao = await autenticarPortal(req, ctx);
      const cscId = partes[2];
      if (!idValido(cscId)) {
        enviar(res, 400, { erro: "Identificador de CSC inválido." });
        return true;
      }
      const resumo = await revogarCscPortal(ctx.db, sessao, cscId);
      enviar(res, 200, resumo);
      return true;
    }

    // POST /portal/sessoes/atual/conclusao
    if (metodo === "POST" && partes.length === 4 && partes[1] === "sessoes" && partes[2] === "atual" && partes[3] === "conclusao") {
      if (!origemAutorizadaOuRecusar(req, res, ctx.origensPermitidas)) return true;
      if (!validarCsrfOuRecusar(req, res)) return true;
      const sessao = await autenticarPortal(req, ctx);
      const resultado = await concluirConfiguracaoPortal(ctx.db, sessao);
      enviar(res, 200, resultado);
      return true;
    }
  } catch (erro) {
    if (tratarErroConhecidoPortal(res, erro)) {
      return true;
    }
    throw erro;
  }

  return false;
}
