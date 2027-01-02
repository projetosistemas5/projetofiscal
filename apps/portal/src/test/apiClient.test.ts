import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErroApiPortal, SessaoIndisponivelError, solicitarOtp, cadastrarCsc, consultarSessaoAtual } from "../lib/apiClient";

function respostaOk(corpo: unknown, cabecalhos: Record<string, string> = {}) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: cabecalhos });
}

function respostaErro(status: number, corpo: unknown, cabecalhos: Record<string, string> = {}) {
  return new Response(JSON.stringify(corpo), { status, headers: cabecalhos });
}

describe("apiClient", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("não envia X-CSRF-Token em uma chamada GET, mesmo com o cookie presente", async () => {
    document.cookie = "mf_portal_csrf=valor-csrf";
    vi.mocked(fetch).mockResolvedValueOnce(
      respostaOk({ sessaoId: "s1", estabelecimentoId: "e1", ambiente: "homologacao", situacao: "em_andamento", expiraEm: "2027-01-01" }),
    );

    await consultarSessaoAtual();

    const [, opcoes] = vi.mocked(fetch).mock.calls[0];
    expect((opcoes?.headers as Record<string, string>)["X-CSRF-Token"]).toBeUndefined();
  });

  it("anexa X-CSRF-Token lido do cookie mf_portal_csrf em chamadas de alteração de estado (POST)", async () => {
    document.cookie = "mf_portal_csrf=abc123";
    vi.mocked(fetch).mockResolvedValueOnce(respostaOk({ id: "csc1", estabelecimentoId: "e1", ambiente: "homologacao", identificadorCsc: "1", status: "ativo", dataAtivacao: "2027-01-01", dataRevogacao: null }));

    await cadastrarCsc({ identificadorCsc: "1", csc: "segredo" });

    const [url, opcoes] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/portal/csc");
    expect((opcoes?.headers as Record<string, string>)["X-CSRF-Token"]).toBe("abc123");
    expect(opcoes?.credentials).toBe("same-origin");
  });

  it("nunca envia X-CSRF-Token quando o cookie não existe, mesmo em chamada mutante", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(respostaOk({ id: "csc1", estabelecimentoId: "e1", ambiente: "homologacao", identificadorCsc: "1", status: "ativo", dataAtivacao: "2027-01-01", dataRevogacao: null }));

    await cadastrarCsc({ identificadorCsc: "1", csc: "segredo" });

    const [, opcoes] = vi.mocked(fetch).mock.calls[0];
    expect((opcoes?.headers as Record<string, string>)["X-CSRF-Token"]).toBeUndefined();
  });

  it("lança ErroApiPortal com a mensagem e as pendências do corpo de erro em uma resposta 409", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      respostaErro(409, { erro: "Ainda há pendências fiscais a resolver.", pendencias: ["certificado_ausente"] }),
    );

    await expect(cadastrarCsc({ identificadorCsc: "1", csc: "x" })).rejects.toMatchObject({
      message: "Ainda há pendências fiscais a resolver.",
      status: 409,
      pendencias: ["certificado_ausente"],
    });
  });

  it("lança especificamente SessaoIndisponivelError em respostas 401 e 404", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(respostaErro(401, { erro: "Sessão inválida ou expirada." }));
    await expect(cadastrarCsc({ identificadorCsc: "1", csc: "x" })).rejects.toBeInstanceOf(SessaoIndisponivelError);

    vi.mocked(fetch).mockResolvedValueOnce(respostaErro(404, { erro: "Sessão não encontrada." }));
    await expect(cadastrarCsc({ identificadorCsc: "1", csc: "x" })).rejects.toBeInstanceOf(SessaoIndisponivelError);
  });

  it("não lança SessaoIndisponivelError para outros status de erro (ex.: 400)", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(respostaErro(400, { erro: "Identificador de CSC inválido." }));
    const erro: unknown = await cadastrarCsc({ identificadorCsc: "1", csc: "x" }).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroApiPortal);
    expect(erro).not.toBeInstanceOf(SessaoIndisponivelError);
  });

  it("lê o cabeçalho Retry-After em retryAfterSegundos", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(respostaErro(429, { erro: "Aguarde antes de tentar novamente." }, { "Retry-After": "30" }));
    const erro: unknown = await solicitarOtp("token").catch((e) => e);
    expect(erro).toBeInstanceOf(ErroApiPortal);
    expect((erro as ErroApiPortal).retryAfterSegundos).toBe(30);
  });

  it("usa mensagem genérica quando o corpo de erro não é JSON válido", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("erro interno de infraestrutura", { status: 500 }));
    const erro: unknown = await solicitarOtp("token").catch((e) => e);
    expect(erro).toBeInstanceOf(ErroApiPortal);
    expect((erro as ErroApiPortal).message).toMatch(/Tente novamente/);
  });
});
