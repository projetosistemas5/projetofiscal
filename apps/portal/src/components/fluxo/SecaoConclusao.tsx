"use client";

/**
 * Tela 6 (conclusão). A conclusão em si é decidida inteiramente pelo backend (ver
 * concluirConfiguracaoPortal em configuracaoPortal.ts) - esta tela só pode chamar o endpoint e
 * mostrar o resultado; nunca altera ambiente nem concede autorização de produção (isso continua
 * sendo decisão exclusiva do administrador, no painel admin).
 */
import { useState } from "react";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Alert";
import { ErroApiPortal } from "../../lib/apiClient";
import type { PendenciaFiscal } from "../../lib/types";

const TEXTO_PENDENCIA: Record<PendenciaFiscal, string> = {
  certificado_ausente: "Certificado digital pendente de envio.",
  csc_ausente: "CSC pendente de cadastro.",
  numeracao_ausente: "Numeração fiscal pendente de configuração pelo administrador.",
};

interface SecaoConclusaoProps {
  prontoParaEmissao: boolean;
  pendencias: PendenciaFiscal[];
  onConcluir: () => Promise<void>;
  onIndisponivel: (erro: unknown) => boolean;
}

export function SecaoConclusao({ prontoParaEmissao, pendencias, onConcluir, onIndisponivel }: SecaoConclusaoProps) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function concluir() {
    setErro(null);
    setEnviando(true);
    try {
      await onConcluir();
    } catch (e) {
      if (onIndisponivel(e)) return;
      if (e instanceof ErroApiPortal && e.pendencias) {
        setErro("Ainda há pendências a resolver antes de concluir. Verifique as seções acima.");
      } else {
        setErro(e instanceof ErroApiPortal ? e.message : "Não foi possível concluir a configuração. Tente novamente.");
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card titulo="Conclusão" descricao="A configuração é enviada para homologação junto ao Motor Fiscal. A liberação para emissão em produção é feita pela administração.">
      {pendencias.length > 0 && (
        <ul className="mb-4 space-y-1.5">
          {pendencias.map((p) => (
            <li key={p} className="text-sm text-amber-700">
              • {TEXTO_PENDENCIA[p]}
            </li>
          ))}
        </ul>
      )}
      {erro && (
        <div className="mb-4">
          <Alert tipo="erro">{erro}</Alert>
        </div>
      )}
      <Button onClick={concluir} carregando={enviando} disabled={!prontoParaEmissao}>
        Concluir configuração
      </Button>
    </Card>
  );
}
