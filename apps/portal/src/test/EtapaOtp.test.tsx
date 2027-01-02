import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EtapaOtp } from "../components/fluxo/EtapaOtp";
import { ErroApiPortal } from "../lib/apiClient";

describe("EtapaOtp", () => {
  it("mostra o e-mail mascarado recebido do backend", () => {
    render(<EtapaOtp emailMascarado="a***@exemplo.com" onConfirmar={vi.fn()} onReenviar={vi.fn()} onIndisponivel={vi.fn()} />);
    expect(screen.getByText(/a\*\*\*@exemplo\.com/)).toBeInTheDocument();
  });

  it("confirma somente com os 6 dígitos digitados, e nunca mais que isso", async () => {
    const onConfirmar = vi.fn().mockResolvedValue(undefined);
    render(<EtapaOtp emailMascarado="a***@exemplo.com" onConfirmar={onConfirmar} onReenviar={vi.fn()} onIndisponivel={vi.fn()} />);

    const usuario = userEvent.setup();
    await usuario.type(screen.getByLabelText(/Código de verificação/), "12345678");
    await usuario.click(screen.getByRole("button", { name: /Confirmar código/ }));

    expect(onConfirmar).toHaveBeenCalledWith("123456");
  });

  it("limpa o campo de código após uma falha na confirmação", async () => {
    const onConfirmar = vi.fn().mockRejectedValue(new ErroApiPortal("Código incorreto.", 400));
    render(<EtapaOtp emailMascarado="a***@exemplo.com" onConfirmar={onConfirmar} onReenviar={vi.fn()} onIndisponivel={vi.fn().mockReturnValue(false)} />);

    const usuario = userEvent.setup();
    const campo = screen.getByLabelText(/Código de verificação/) as HTMLInputElement;
    await usuario.type(campo, "999999");
    await usuario.click(screen.getByRole("button", { name: /Confirmar código/ }));

    await waitFor(() => expect(screen.getByText("Código incorreto.")).toBeInTheDocument());
    expect(campo.value).toBe("");
  });

  it("ao reenviar e receber um tempo de espera, mostra quantos segundos faltam", async () => {
    const onReenviar = vi.fn().mockRejectedValue(new ErroApiPortal("Aguarde.", 429, undefined, 45));
    render(<EtapaOtp emailMascarado="a***@exemplo.com" onConfirmar={vi.fn()} onReenviar={onReenviar} onIndisponivel={vi.fn().mockReturnValue(false)} />);

    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole("button", { name: /Reenviar código/ }));

    await waitFor(() => expect(screen.getByText(/Aguarde 45 segundos/)).toBeInTheDocument());
  });

  it("transiciona para a fase de indisponibilidade quando a sessão já não existe mais", async () => {
    const onIndisponivel = vi.fn().mockReturnValue(true);
    const onConfirmar = vi.fn().mockRejectedValue(new Error("sessão indisponível"));
    render(<EtapaOtp emailMascarado="a***@exemplo.com" onConfirmar={onConfirmar} onReenviar={vi.fn()} onIndisponivel={onIndisponivel} />);

    const usuario = userEvent.setup();
    await usuario.type(screen.getByLabelText(/Código de verificação/), "123456");
    await usuario.click(screen.getByRole("button", { name: /Confirmar código/ }));

    await waitFor(() => expect(onIndisponivel).toHaveBeenCalled());
    // Quando onIndisponivel assume o controle, esta tela não mostra seu próprio erro genérico.
    expect(screen.queryByText(/Não foi possível confirmar/)).not.toBeInTheDocument();
  });
});
