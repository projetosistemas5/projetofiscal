"use client";

/**
 * Tela 1 (abertura do link). Não existe endpoint passivo de "validar token sem efeito colateral"
 * - a única forma de validar o link é chamar POST /sessoes/:token/verificacao, que já dispara o
 * envio do OTP por e-mail. Por isso esta tela nunca mostra dado nenhum do estabelecimento antes
 * da validação: é só um botão que, ao ser clicado, valida o link e já inicia a verificação de
 * identidade - qualquer 404/403/429 aparece aqui mesmo, sem avançar.
 */
import { useState } from "react";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Alert";
import { ErroApiPortal } from "../../lib/apiClient";

export function EtapaAbertura({ onReceberCodigo }: { onReceberCodigo: () => Promise<void> }) {
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function receber() {
    setCarregando(true);
    setErro(null);
    try {
      await onReceberCodigo();
    } catch (e) {
      setErro(e instanceof ErroApiPortal ? e.message : "Não foi possível validar este link. Tente novamente em instantes.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <Card titulo="Configuração fiscal" descricao="Este link foi enviado pela sua empresa para concluir a configuração fiscal do estabelecimento.">
      <p className="mb-4 text-sm text-neutral-600">
        Para continuar, vamos confirmar sua identidade enviando um código de verificação para o e-mail já cadastrado.
      </p>
      {erro && (
        <div className="mb-4">
          <Alert tipo="erro">{erro}</Alert>
        </div>
      )}
      <Button onClick={receber} carregando={carregando} className="w-full sm:w-auto">
        Receber código de verificação
      </Button>
    </Card>
  );
}
