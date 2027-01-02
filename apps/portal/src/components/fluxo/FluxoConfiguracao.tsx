"use client";

/** Componente raiz do fluxo do Portal - escolhe a tela de acordo com a fase do useFluxoPortal. */
import { useFluxoPortal } from "../../lib/useFluxoPortal";
import { EtapaAbertura } from "./EtapaAbertura";
import { EtapaOtp } from "./EtapaOtp";
import { PainelConfiguracao } from "./PainelConfiguracao";
import { TelaConcluida } from "./TelaConcluida";
import { TelaIndisponivel } from "./TelaIndisponivel";

export function FluxoConfiguracao({ token }: { token: string }) {
  const { estado, acoes } = useFluxoPortal(token);

  switch (estado.fase) {
    case "abertura":
      return <EtapaAbertura onReceberCodigo={acoes.solicitarCodigo} />;
    case "otp":
      return (
        <EtapaOtp
          emailMascarado={estado.emailMascarado}
          onConfirmar={acoes.confirmarCodigo}
          onReenviar={acoes.solicitarCodigo}
          onIndisponivel={acoes.tratarComoIndisponivelSeForOCaso}
        />
      );
    case "configuracao":
      return (
        <PainelConfiguracao
          config={estado.config}
          onAtualizarConfiguracao={acoes.recarregarConfiguracao}
          onConcluido={acoes.marcarConcluido}
          onIndisponivel={acoes.tratarComoIndisponivelSeForOCaso}
        />
      );
    case "concluido":
      return <TelaConcluida />;
    case "indisponivel":
      return <TelaIndisponivel mensagem={estado.mensagem} />;
  }
}
