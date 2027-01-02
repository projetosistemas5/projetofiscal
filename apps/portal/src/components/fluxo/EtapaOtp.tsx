"use client";

/** Tela 2 (verificação de identidade). */
import { useState, type FormEvent } from "react";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { ErroApiPortal } from "../../lib/apiClient";

interface EtapaOtpProps {
  emailMascarado: string;
  onConfirmar: (codigo: string) => Promise<void>;
  onReenviar: () => Promise<void>;
  onIndisponivel: (erro: unknown) => boolean;
}

export function EtapaOtp({ emailMascarado, onConfirmar, onReenviar, onIndisponivel }: EtapaOtpProps) {
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [reenviando, setReenviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setErro(null);
    setAviso(null);
    try {
      await onConfirmar(codigo);
    } catch (e) {
      // Limpa o código digitado em qualquer falha - nunca mantém um código inválido no campo.
      setCodigo("");
      if (onIndisponivel(e)) return;
      setErro(e instanceof ErroApiPortal ? e.message : "Não foi possível confirmar o código. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  async function reenviar() {
    setReenviando(true);
    setErro(null);
    setAviso(null);
    try {
      await onReenviar();
      setAviso("Um novo código foi enviado.");
    } catch (e) {
      if (onIndisponivel(e)) return;
      if (e instanceof ErroApiPortal && e.retryAfterSegundos) {
        setErro(`Aguarde ${e.retryAfterSegundos} segundos antes de solicitar um novo código.`);
      } else {
        setErro(e instanceof ErroApiPortal ? e.message : "Não foi possível reenviar o código.");
      }
    } finally {
      setReenviando(false);
    }
  }

  return (
    <Card titulo="Verificação de identidade" descricao={`Enviamos um código de 6 dígitos para ${emailMascarado}.`}>
      <form onSubmit={confirmar} className="space-y-4">
        <div>
          <label htmlFor="codigo-otp" className="mb-1.5 block text-xs font-medium text-neutral-600">
            Código de verificação
          </label>
          <Input
            id="codigo-otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className="text-center text-lg tracking-[0.5em]"
            disabled={enviando}
            invalido={!!erro}
          />
        </div>
        {erro && <Alert tipo="erro">{erro}</Alert>}
        {aviso && !erro && <Alert tipo="sucesso">{aviso}</Alert>}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button type="submit" carregando={enviando} disabled={codigo.length !== 6} className="sm:w-auto">
            Confirmar código
          </Button>
          <Button type="button" variante="secundario" carregando={reenviando} onClick={reenviar} className="sm:w-auto">
            Reenviar código
          </Button>
        </div>
      </form>
    </Card>
  );
}
