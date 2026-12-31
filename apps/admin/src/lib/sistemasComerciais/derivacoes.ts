import type { CredencialAcesso, SituacaoCredencial } from "./types";

/**
 * Situacao da credencial - SEMPRE calculada, nunca armazenada (mesmo
 * principio ja aplicado ao certificado digital na Etapa 3: evita um campo
 * que alguem precisaria lembrar de atualizar quando a data de expiracao
 * chegasse). Revogacao e permanente e tem prioridade sobre expiracao.
 */
export function calcularSituacaoCredencial(credencial: CredencialAcesso, agora: Date = new Date()): SituacaoCredencial {
  if (credencial.revogadaEm) return "revogada";
  if (credencial.expiraEm && new Date(credencial.expiraEm).getTime() < agora.getTime()) return "expirada";
  return "ativa";
}
