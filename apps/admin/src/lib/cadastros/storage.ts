/**
 * Camada de persistencia local (Etapa 2) - unico lugar do painel que acessa
 * `localStorage` diretamente. Empresas/estabelecimentos (em
 * src/lib/cadastros/*Service.ts) sempre passam por aqui, nunca pelo
 * `localStorage` global - assim, quando a API real existir, basta trocar a
 * implementacao destas duas funcoes (ou os servicos que as chamam) sem
 * reescrever nenhuma tela.
 *
 * Guardado sempre client-side; chamar fora do navegador (ex.: durante SSR)
 * devolve uma lista vazia em vez de lancar erro.
 */
function dentroDoNavegador(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function lerLista<T>(chave: string): T[] {
  if (!dentroDoNavegador()) return [];
  const bruto = window.localStorage.getItem(chave);
  if (!bruto) return [];
  try {
    const dados = JSON.parse(bruto);
    return Array.isArray(dados) ? (dados as T[]) : [];
  } catch {
    return [];
  }
}

export function salvarLista<T>(chave: string, itens: T[]): void {
  if (!dentroDoNavegador()) return;
  window.localStorage.setItem(chave, JSON.stringify(itens));
}

/** true se a chave nunca foi gravada (nem com lista vazia) - usado para decidir se o seed de demonstracao deve rodar. */
export function chaveNuncaGravada(chave: string): boolean {
  if (!dentroDoNavegador()) return true;
  return window.localStorage.getItem(chave) === null;
}
