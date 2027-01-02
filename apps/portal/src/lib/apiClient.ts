/**
 * Cliente HTTP centralizado do Portal (Etapa 4.3.2) - UNICO ponto que chama a API Fiscal. Todo
 * componente usa estas funcoes, nunca `fetch` direto.
 *
 * Endereco: sempre relativo (`/api/portal/...`), nunca absoluto - o navegador so enxerga o
 * proprio origin do Portal; quem sabe onde a API Fiscal esta de verdade e o Rewrite do
 * `next.config.ts` (servidor), nunca este arquivo (nunca `NEXT_PUBLIC_*`, que iria parar no
 * bundle do navegador). Por isso nao ha nenhuma variavel de ambiente para configurar aqui - a
 * "configuracao por variavel de ambiente" pedida fica inteira do lado do servidor.
 *
 * `credentials: "same-origin"` (nunca "include"): o ponto inteiro do Rewrite e fazer o
 * navegador enxergar isto como MESMA origem - "include" e para credenciais CROSS-origin, que
 * nunca deveria ser necessario aqui. Se algum dia uma chamada precisar de "include", isso
 * significa que o Rewrite parou de funcionar - melhor a chamada falhar de forma obvia.
 *
 * CSRF double-submit: o valor vem do cookie `mf_portal_csrf` (NAO HttpOnly, de proposito - ver
 * rotasPortal.ts), lido em cada chamada de alteracao de estado, nunca cacheado em variavel/
 * estado do React - ler direto do cookie garante que o valor usado e sempre o mais recente
 * emitido pelo backend, sem nenhuma logica de sincronizacao.
 */
import type {
  ErroPortalResposta,
  PendenciaFiscal,
  SolicitarOtpResposta,
  ConfirmarOtpResposta,
  SessaoTrabalhoAtual,
  ConfiguracaoPortalResposta,
  CertificadoResumo,
  CscResumo,
} from "./types";

const BASE = "/api/portal";
const METODOS_MUTANTES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export class ErroApiPortal extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly pendencias?: PendenciaFiscal[],
    public readonly retryAfterSegundos?: number,
  ) {
    super(message);
    this.name = "ErroApiPortal";
  }
}

/** Sessão encerrada/expirada/revogada - nunca diferenciado de "nunca existiu" (mesmo 401/404 do backend). */
export class SessaoIndisponivelError extends ErroApiPortal {}

function lerCookie(nome: string): string | null {
  if (typeof document === "undefined") return null;
  const alvo = `${nome}=`;
  for (const parte of document.cookie.split(";")) {
    const valor = parte.trim();
    if (valor.startsWith(alvo)) return decodeURIComponent(valor.slice(alvo.length));
  }
  return null;
}

async function chamar<T>(caminho: string, opcoes: { metodo?: string; corpo?: unknown } = {}): Promise<T> {
  const metodo = opcoes.metodo ?? "GET";
  const headers: Record<string, string> = {};
  if (opcoes.corpo !== undefined) headers["Content-Type"] = "application/json";
  if (METODOS_MUTANTES.has(metodo)) {
    const csrf = lerCookie("mf_portal_csrf");
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }

  const resposta = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    credentials: "same-origin",
    headers,
    body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
  });

  const retryAfterCabecalho = resposta.headers.get("retry-after");
  const retryAfterSegundos = retryAfterCabecalho ? Number(retryAfterCabecalho) : undefined;

  if (!resposta.ok) {
    let corpo: ErroPortalResposta | null = null;
    try {
      corpo = await resposta.json();
    } catch {
      // corpo nao-JSON (ex.: erro de infraestrutura) - mensagem generica abaixo.
    }
    const mensagem = corpo?.erro ?? "Não foi possível completar esta operação. Tente novamente em instantes.";
    if (resposta.status === 401 || resposta.status === 404) {
      throw new SessaoIndisponivelError(mensagem, resposta.status, corpo?.pendencias, retryAfterSegundos);
    }
    throw new ErroApiPortal(mensagem, resposta.status, corpo?.pendencias, retryAfterSegundos);
  }

  if (resposta.status === 204) return undefined as T;
  return (await resposta.json()) as T;
}

export function solicitarOtp(token: string) {
  return chamar<SolicitarOtpResposta>(`/sessoes/${encodeURIComponent(token)}/verificacao`, { metodo: "POST" });
}

export function confirmarOtp(token: string, codigo: string) {
  return chamar<ConfirmarOtpResposta>(`/sessoes/${encodeURIComponent(token)}/verificacao/confirmacao`, {
    metodo: "POST",
    corpo: { codigo },
  });
}

export function consultarSessaoAtual() {
  return chamar<SessaoTrabalhoAtual>("/sessoes/atual");
}

export function consultarConfiguracao() {
  return chamar<ConfiguracaoPortalResposta>("/configuracao");
}

export function enviarCertificado(entrada: { pfxBase64: string; senha: string }) {
  return chamar<CertificadoResumo>("/certificado", { metodo: "POST", corpo: entrada });
}

export function cadastrarCsc(entrada: { identificadorCsc: string; csc: string }) {
  return chamar<CscResumo>("/csc", { metodo: "POST", corpo: entrada });
}

export function revogarCsc(id: string) {
  return chamar<CscResumo>(`/csc/${encodeURIComponent(id)}/revogacao`, { metodo: "POST" });
}

export function concluirConfiguracao() {
  return chamar<ConfiguracaoPortalResposta>("/sessoes/atual/conclusao", { metodo: "POST" });
}
