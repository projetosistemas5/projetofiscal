import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SecaoCertificado } from "../components/fluxo/SecaoCertificado";
import { LIMITE_PFX_BRUTO_BYTES } from "../lib/limites";
import { ErroApiPortal } from "../lib/apiClient";

vi.mock("../lib/apiClient", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/apiClient")>();
  return { ...real, enviarCertificado: vi.fn() };
});

import { enviarCertificado } from "../lib/apiClient";

function arquivoDeTamanho(bytes: number, nome = "certificado.pfx"): File {
  return new File([new Uint8Array(bytes)], nome, { type: "application/x-pkcs12" });
}

describe("SecaoCertificado", () => {
  beforeEach(() => {
    vi.mocked(enviarCertificado).mockReset();
  });

  it("rejeita, só no navegador, um arquivo maior que o limite - sem chamar a API e limpando os campos", async () => {
    const onAtualizado = vi.fn();
    const onIndisponivel = vi.fn();
    render(<SecaoCertificado certificado={null} onAtualizado={onAtualizado} onIndisponivel={onIndisponivel} />);

    const usuario = userEvent.setup();
    const arquivoGrande = arquivoDeTamanho(LIMITE_PFX_BRUTO_BYTES + 1);
    await usuario.upload(screen.getByLabelText(/Arquivo do certificado/), arquivoGrande);
    await usuario.type(screen.getByLabelText(/Senha do certificado/), "senha123");
    await usuario.click(screen.getByRole("button", { name: /Enviar certificado/ }));

    await waitFor(() => expect(screen.getByText(/excede o limite/)).toBeInTheDocument());
    expect(enviarCertificado).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/Senha do certificado/) as HTMLInputElement).value).toBe("");
  });

  it("envia o certificado codificado em base64 e limpa arquivo/senha após o envio bem-sucedido", async () => {
    vi.mocked(enviarCertificado).mockResolvedValue({
      id: "c1",
      estabelecimentoId: "e1",
      ambiente: "homologacao",
      situacao: "ativo",
      fingerprint: "abc",
      validadeInicio: "2027-01-01",
      validadeFim: "2028-01-01",
      criadoEm: "2027-01-01",
    });
    const onAtualizado = vi.fn().mockResolvedValue(undefined);
    render(<SecaoCertificado certificado={null} onAtualizado={onAtualizado} onIndisponivel={vi.fn()} />);

    const usuario = userEvent.setup();
    await usuario.upload(screen.getByLabelText(/Arquivo do certificado/), arquivoDeTamanho(1024));
    await usuario.type(screen.getByLabelText(/Senha do certificado/), "senha123");
    await usuario.click(screen.getByRole("button", { name: /Enviar certificado/ }));

    await waitFor(() => expect(screen.getByText(/enviado com sucesso/)).toBeInTheDocument());
    expect(enviarCertificado).toHaveBeenCalledWith({ pfxBase64: expect.any(String), senha: "senha123" });
    expect(onAtualizado).toHaveBeenCalled();
    expect((screen.getByLabelText(/Senha do certificado/) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/Arquivo do certificado/) as HTMLInputElement).files?.length).toBe(0);
  });

  it("também limpa arquivo/senha quando a API recusa o certificado (ex.: senha incorreta)", async () => {
    vi.mocked(enviarCertificado).mockRejectedValue(new ErroApiPortal("Senha do certificado incorreta.", 400));
    render(<SecaoCertificado certificado={null} onAtualizado={vi.fn()} onIndisponivel={vi.fn().mockReturnValue(false)} />);

    const usuario = userEvent.setup();
    await usuario.upload(screen.getByLabelText(/Arquivo do certificado/), arquivoDeTamanho(1024));
    await usuario.type(screen.getByLabelText(/Senha do certificado/), "senha-errada");
    await usuario.click(screen.getByRole("button", { name: /Enviar certificado/ }));

    await waitFor(() => expect(screen.getByText("Senha do certificado incorreta.")).toBeInTheDocument());
    expect((screen.getByLabelText(/Senha do certificado/) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/Arquivo do certificado/) as HTMLInputElement).files?.length).toBe(0);
  });
});
