import { DOCUMENTOS_SEED, EVENTOS_FISCAIS_SEED, TENTATIVAS_SEED, TODOS_DOCUMENTOS_SEED } from "./seed";
import type { DocumentoFiscal, EventoFiscal, TentativaTransmissao } from "./types";

/**
 * Serviço SOMENTE LEITURA - este domínio não tem formulário de criação/
 * edição (ver nota em types.ts) e não usa localStorage. Quando a integração
 * real existir, estas funções serão as únicas a trocar de implementação
 * (passam a chamar apps/fiscal-api em vez do array em memória); o restante
 * do painel (componentes, páginas) não precisa mudar.
 */

export function listarDocumentosFiscais(): DocumentoFiscal[] {
  return TODOS_DOCUMENTOS_SEED;
}

export function buscarDocumentoFiscalPorId(id: string): DocumentoFiscal | null {
  return TODOS_DOCUMENTOS_SEED.find((d) => d.id === id) ?? null;
}

export function buscarDocumentoPorChaveAcesso(chave: string): DocumentoFiscal | null {
  return TODOS_DOCUMENTOS_SEED.find((d) => d.chaveAcesso === chave) ?? null;
}

export function listarTentativasPorDocumento(documentoId: string): TentativaTransmissao[] {
  return TENTATIVAS_SEED.filter((t) => t.documentoId === documentoId).sort((a, b) => a.tentativa - b.tentativa);
}

export function listarEventosFiscaisPorDocumento(documentoId: string): EventoFiscal[] {
  return EVENTOS_FISCAIS_SEED.filter((e) => e.documentoId === documentoId);
}

export function listarTodosEventosFiscais(): EventoFiscal[] {
  return EVENTOS_FISCAIS_SEED;
}

/** Reexportado para os poucos lugares que precisam só dos 8 documentos "de vitrine" (ex.: relatório). */
export const DOCUMENTOS_VITRINE = DOCUMENTOS_SEED;
