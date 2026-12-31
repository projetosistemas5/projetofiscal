import type { TomStatusPill } from "@/components/ui/StatusPill";
import {
  LABEL_SITUACAO_AUTORIZACAO,
  LABEL_SITUACAO_CREDENCIAL,
  LABEL_SITUACAO_INTEGRACAO_API,
  type SituacaoAutorizacao,
  type SituacaoCredencial,
  type SituacaoIntegracaoApi,
} from "@/lib/sistemasComerciais/types";

export function apresentarSituacaoIntegracao(situacao: SituacaoIntegracaoApi): { label: string; tom: TomStatusPill } {
  const tom: Record<SituacaoIntegracaoApi, TomStatusPill> = { pendente: "atencao", ativa: "sucesso", inativa: "neutro" };
  return { label: LABEL_SITUACAO_INTEGRACAO_API[situacao], tom: tom[situacao] };
}

export function apresentarSituacaoAutorizacao(situacao: SituacaoAutorizacao | null): { label: string; tom: TomStatusPill } {
  if (situacao === null) return { label: "Não autorizado", tom: "neutro" };
  const tom: Record<SituacaoAutorizacao, TomStatusPill> = { autorizado: "sucesso", revogado: "neutro" };
  return { label: LABEL_SITUACAO_AUTORIZACAO[situacao], tom: tom[situacao] };
}

export function apresentarSituacaoCredencial(situacao: SituacaoCredencial): { label: string; tom: TomStatusPill } {
  const tom: Record<SituacaoCredencial, TomStatusPill> = { ativa: "sucesso", expirada: "atencao", revogada: "erro" };
  return { label: LABEL_SITUACAO_CREDENCIAL[situacao], tom: tom[situacao] };
}
