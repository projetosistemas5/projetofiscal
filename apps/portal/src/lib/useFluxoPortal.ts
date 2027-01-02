"use client";

/**
 * Estado do fluxo de configuracao (Etapa 4.3.2) - hook UNICO que guarda em qual fase o cliente
 * esta e os dados de sessao/configuracao ja carregados. Nenhum dado sensivel (PFX/senha/CSC em
 * claro/token de trabalho) passa por aqui - o token de trabalho vive so no cookie HttpOnly
 * (nunca legivel por JavaScript, portanto nunca poderia estar aqui mesmo que quisessemos), e
 * PFX/senha/CSC em claro sao responsabilidade exclusiva dos componentes de formulario
 * (ComponentesCertificado/Csc), que os descartam logo apos o envio - nunca sobem ate este hook.
 *
 * Por que 3 fases (nao 6 telas lineares): apos autenticado, certificado e CSC sao SECOES
 * independentes da mesma fase "configuracao", nao passos obrigatorios em sequencia. Uma sessao
 * reaberta (ex.: o cliente ja cadastrou o certificado numa sessao anterior e volta so para
 * tratar o CSC) mostra o estado real de cada secao, sem forcar o cliente a repetir o que ja foi
 * feito - ver relatorio desta etapa para a justificativa completa desta escolha de UX.
 */
import { useCallback, useState } from "react";
import {
  solicitarOtp,
  confirmarOtp,
  consultarConfiguracao,
  ErroApiPortal,
  SessaoIndisponivelError,
} from "./apiClient";
import type { Ambiente, ConfiguracaoPortalResposta } from "./types";

export interface SessaoInfo {
  sessaoId: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
}

export type FaseFluxo =
  | { fase: "abertura" }
  | { fase: "otp"; emailMascarado: string; expiraEm: string }
  | { fase: "configuracao"; sessao: SessaoInfo; config: ConfiguracaoPortalResposta }
  | { fase: "concluido"; config: ConfiguracaoPortalResposta }
  | { fase: "indisponivel"; mensagem: string };

export function useFluxoPortal(token: string) {
  const [estado, setEstado] = useState<FaseFluxo>({ fase: "abertura" });

  /** Centraliza "sessao expirada/invalida/revogada" - qualquer tela que chame isto no catch
   * troca para a fase global de indisponibilidade quando for o caso, sem duplicar a logica. */
  const tratarComoIndisponivelSeForOCaso = useCallback((erro: unknown): boolean => {
    if (erro instanceof SessaoIndisponivelError) {
      setEstado({ fase: "indisponivel", mensagem: erro.message });
      return true;
    }
    return false;
  }, []);

  const solicitarCodigo = useCallback(async () => {
    const resposta = await solicitarOtp(token);
    setEstado({ fase: "otp", emailMascarado: resposta.emailMascarado, expiraEm: resposta.expiraEm });
  }, [token]);

  const confirmarCodigo = useCallback(
    async (codigo: string) => {
      const resposta = await confirmarOtp(token, codigo);
      const config = await consultarConfiguracao();
      setEstado({
        fase: "configuracao",
        sessao: { sessaoId: resposta.sessaoId, estabelecimentoId: resposta.estabelecimentoId, ambiente: resposta.ambiente },
        config,
      });
    },
    [token],
  );

  const recarregarConfiguracao = useCallback(async () => {
    const config = await consultarConfiguracao();
    setEstado((atual) => (atual.fase === "configuracao" ? { ...atual, config } : atual));
    return config;
  }, []);

  const marcarConcluido = useCallback((config: ConfiguracaoPortalResposta) => {
    setEstado({ fase: "concluido", config });
  }, []);

  return {
    estado,
    acoes: { solicitarCodigo, confirmarCodigo, recarregarConfiguracao, marcarConcluido, tratarComoIndisponivelSeForOCaso },
  };
}

export { ErroApiPortal, SessaoIndisponivelError };
