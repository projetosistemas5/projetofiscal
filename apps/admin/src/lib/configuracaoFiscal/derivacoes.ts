import type { Estabelecimento } from "@/lib/cadastros/types";
import type { CertificadoDigital, ConfiguracaoCsc, SerieNumeracao, SituacaoCertificado, SituacaoConfiguracaoFiscal } from "./types";

/**
 * Limiar administrativo de demonstracao (nao e uma regra da SEFAZ) usado so
 * para decidir quando exibir o alerta visual de "proximo do vencimento".
 */
const DIAS_ALERTA_VENCIMENTO = 30;

export function calcularSituacaoCertificado(
  certificado: CertificadoDigital | null,
  agora: Date = new Date(),
): SituacaoCertificado {
  if (!certificado) return "nao_cadastrado";
  const validade = new Date(`${certificado.dataValidade}T23:59:59`);
  const diffDias = (validade.getTime() - agora.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDias < 0) return "expirado";
  if (diffDias <= DIAS_ALERTA_VENCIMENTO) return "proximo_vencimento";
  return "valido";
}

interface ParametrosSituacaoConfiguracaoFiscal {
  estabelecimento: Estabelecimento;
  certificado: CertificadoDigital | null;
  cscDoAmbienteAtual: ConfiguracaoCsc | null;
  serieDoAmbienteAtual: SerieNumeracao | null;
}

/**
 * Situacao da configuracao fiscal do estabelecimento - SEMPRE calculada, nunca
 * armazenada (ver nota em types.ts). Considera apenas o certificado (unico
 * por estabelecimento) e o CSC/serie do ambiente ATUALMENTE configurado no
 * estabelecimento (Estabelecimento.ambiente) - o outro ambiente pode estar
 * sendo preparado com antecedencia sem afetar esta situacao.
 */
export function calcularSituacaoConfiguracaoFiscal({
  estabelecimento,
  certificado,
  cscDoAmbienteAtual,
  serieDoAmbienteAtual,
}: ParametrosSituacaoConfiguracaoFiscal): SituacaoConfiguracaoFiscal {
  if (estabelecimento.situacao === "inativo") return "inativa";

  const situacaoCertificado = calcularSituacaoCertificado(certificado);
  const certificadoOk = situacaoCertificado === "valido" || situacaoCertificado === "proximo_vencimento";
  const cscOk = cscDoAmbienteAtual?.situacao === "configurado";
  const serieOk = serieDoAmbienteAtual?.situacao === "ativa";

  const prontos = [certificadoOk, cscOk, serieOk].filter(Boolean).length;
  if (prontos === 0) return "nao_configurada";
  if (prontos === 3) return "configurada";
  return "incompleta";
}
