/**
 * Espelha `LIMITE_PFX_BRUTO_BYTES` de apps/fiscal-api/src/servicos/configuracaoPortal.ts - so
 * para dar feedback ao cliente ANTES de ler/codificar o arquivo inteiro (UX), nunca como a
 * validacao real (essa e sempre o backend). Se o backend mudar este valor, este numero precisa
 * ser atualizado junto - nao ha um jeito de buscar isto em tempo de execucao sem expor mais
 * contrato do que o necessario.
 */
export const LIMITE_PFX_BRUTO_BYTES = 256 * 1024;
