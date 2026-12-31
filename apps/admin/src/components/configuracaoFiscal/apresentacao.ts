import type { TomStatusPill } from "@/components/ui/StatusPill";
import {
  LABEL_SITUACAO_CERTIFICADO,
  LABEL_SITUACAO_CONFIGURACAO_FISCAL,
  LABEL_SITUACAO_CSC,
  LABEL_SITUACAO_SERIE,
  type SituacaoCertificado,
  type SituacaoConfiguracaoFiscal,
  type SituacaoCsc,
  type SituacaoSerie,
} from "@/lib/configuracaoFiscal/types";

/** Mapeia cada "situacao" do dominio de configuracao fiscal (Etapa 3) para o rotulo e o tom visual do StatusPill. */
export function apresentarSituacaoCertificado(situacao: SituacaoCertificado): { label: string; tom: TomStatusPill } {
  const tom: Record<SituacaoCertificado, TomStatusPill> = {
    nao_cadastrado: "neutro",
    valido: "sucesso",
    proximo_vencimento: "atencao",
    expirado: "erro",
  };
  return { label: LABEL_SITUACAO_CERTIFICADO[situacao], tom: tom[situacao] };
}

export function apresentarSituacaoCsc(situacao: SituacaoCsc | null): { label: string; tom: TomStatusPill } {
  if (situacao === null) return { label: "Não configurado", tom: "neutro" };
  const tom: Record<SituacaoCsc, TomStatusPill> = { configurado: "sucesso", inativo: "neutro" };
  return { label: LABEL_SITUACAO_CSC[situacao], tom: tom[situacao] };
}

export function apresentarSituacaoSerie(situacao: SituacaoSerie | null): { label: string; tom: TomStatusPill } {
  if (situacao === null) return { label: "Não definida", tom: "neutro" };
  const tom: Record<SituacaoSerie, TomStatusPill> = { ativa: "sucesso", inativa: "neutro" };
  return { label: LABEL_SITUACAO_SERIE[situacao], tom: tom[situacao] };
}

export function apresentarSituacaoConfiguracaoFiscal(situacao: SituacaoConfiguracaoFiscal): { label: string; tom: TomStatusPill } {
  const tom: Record<SituacaoConfiguracaoFiscal, TomStatusPill> = {
    nao_configurada: "neutro",
    incompleta: "atencao",
    configurada: "sucesso",
    inativa: "neutro",
  };
  return { label: LABEL_SITUACAO_CONFIGURACAO_FISCAL[situacao], tom: tom[situacao] };
}
