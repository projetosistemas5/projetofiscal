/**
 * Garante, ao longo do fluxo inteiro (abertura -> otp -> configuração), que nada é gravado em
 * localStorage/sessionStorage - nenhum token de trabalho, OTP ou segredo pode acabar ali (só o
 * cookie HttpOnly, que o JavaScript nem consegue ler, guarda a sessão).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FluxoConfiguracao } from "../components/fluxo/FluxoConfiguracao";

function respostaPara(url: string): Response {
  if (url.endsWith("/verificacao")) {
    return new Response(JSON.stringify({ sessaoId: "s1", emailMascarado: "a***@exemplo.com", expiraEm: "2027-01-01" }), { status: 200 });
  }
  if (url.endsWith("/verificacao/confirmacao")) {
    return new Response(JSON.stringify({ sessaoId: "s1", estabelecimentoId: "e1", ambiente: "homologacao", expiraEm: "2027-01-01" }), { status: 200 });
  }
  if (url.endsWith("/configuracao")) {
    return new Response(
      JSON.stringify({
        estabelecimentoId: "e1",
        ambiente: "homologacao",
        prontoParaEmissao: false,
        pendencias: ["certificado_ausente", "csc_ausente"],
        configuracaoFiscal: { uf: "MG", inscricaoEstadual: "123", versaoQrcode: "2.00", seriePadrao: 1 },
        certificado: null,
        csc: { quantidadeAtivos: 0 },
        cscAtivos: [],
      }),
      { status: 200 },
    );
  }
  throw new Error(`URL não prevista neste teste: ${url}`);
}

describe("fluxo do Portal - nunca persiste nada no navegador", () => {
  let setItemLocal: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => Promise.resolve(respostaPara(String(input)))));
    setItemLocal = vi.spyOn(Storage.prototype, "setItem");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setItemLocal.mockRestore();
  });

  it("percorre abertura -> otp -> configuração sem nunca chamar localStorage.setItem/sessionStorage.setItem", async () => {
    render(<FluxoConfiguracao token="tok-123" />);
    const usuario = userEvent.setup();

    await usuario.click(screen.getByRole("button", { name: /Receber código de verificação/ }));
    await waitFor(() => expect(screen.getByLabelText(/Código de verificação/)).toBeInTheDocument());

    await usuario.type(screen.getByLabelText(/Código de verificação/), "123456");
    await usuario.click(screen.getByRole("button", { name: /Confirmar código/ }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "Certificado digital" })).toBeInTheDocument());

    expect(setItemLocal).not.toHaveBeenCalled();
  });
});
