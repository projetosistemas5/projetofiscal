import type { Estabelecimento, EstabelecimentoFormValues } from "@/lib/cadastros/types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { ESTABELECIMENTOS_SEED } from "@/lib/cadastros/seed";
import { somenteDigitos } from "@/lib/cadastros/validacaoCnpj";

const CHAVE = "motor-fiscal:admin:estabelecimentos:v1";

function carregar(): Estabelecimento[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, ESTABELECIMENTOS_SEED);
    return ESTABELECIMENTOS_SEED;
  }
  return lerLista<Estabelecimento>(CHAVE);
}

export class EstabelecimentoNaoEncontradoError extends Error {
  constructor(id: string) {
    super(`Estabelecimento ${id} não encontrado.`);
    this.name = "EstabelecimentoNaoEncontradoError";
  }
}

export class CnpjJaCadastradoError extends Error {
  constructor() {
    super("Já existe um estabelecimento cadastrado com este CNPJ.");
    this.name = "CnpjJaCadastradoError";
  }
}

export function listarEstabelecimentos(): Estabelecimento[] {
  return carregar();
}

export function listarEstabelecimentosPorEmpresa(empresaId: string): Estabelecimento[] {
  return carregar().filter((e) => e.empresaId === empresaId);
}

export function contarEstabelecimentosPorEmpresa(empresaId: string): number {
  return listarEstabelecimentosPorEmpresa(empresaId).length;
}

export function buscarEstabelecimentoPorId(id: string): Estabelecimento | null {
  return carregar().find((e) => e.id === id) ?? null;
}

export function cnpjJaUtilizado(cnpj: string, ignorarId?: string): boolean {
  const digitos = somenteDigitos(cnpj);
  return carregar().some((e) => e.id !== ignorarId && somenteDigitos(e.cnpj) === digitos);
}

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `estab-${Date.now()}`;
}

export function criarEstabelecimento(valores: EstabelecimentoFormValues): Estabelecimento {
  if (cnpjJaUtilizado(valores.cnpj)) throw new CnpjJaCadastradoError();

  const agora = new Date().toISOString();
  const estabelecimento: Estabelecimento = { ...valores, id: gerarId(), criadoEm: agora, atualizadoEm: agora };
  const lista = carregar();
  salvarLista(CHAVE, [...lista, estabelecimento]);
  return estabelecimento;
}

export function atualizarEstabelecimento(id: string, valores: EstabelecimentoFormValues): Estabelecimento {
  if (cnpjJaUtilizado(valores.cnpj, id)) throw new CnpjJaCadastradoError();

  const lista = carregar();
  const indice = lista.findIndex((e) => e.id === id);
  if (indice === -1) throw new EstabelecimentoNaoEncontradoError(id);

  const atualizado: Estabelecimento = { ...lista[indice], ...valores, atualizadoEm: new Date().toISOString() };
  const nova = [...lista];
  nova[indice] = atualizado;
  salvarLista(CHAVE, nova);
  return atualizado;
}

function alterarSituacao(id: string, situacao: Estabelecimento["situacao"]): Estabelecimento {
  const lista = carregar();
  const indice = lista.findIndex((e) => e.id === id);
  if (indice === -1) throw new EstabelecimentoNaoEncontradoError(id);

  const atualizado: Estabelecimento = { ...lista[indice], situacao, atualizadoEm: new Date().toISOString() };
  const nova = [...lista];
  nova[indice] = atualizado;
  salvarLista(CHAVE, nova);
  return atualizado;
}

export function inativarEstabelecimento(id: string): Estabelecimento {
  return alterarSituacao(id, "inativo");
}

export function ativarEstabelecimento(id: string): Estabelecimento {
  return alterarSituacao(id, "ativo");
}

/** Restaura a lista para os dados de demonstracao originais (Etapa 2 - facilita testar/demonstrar). */
export function restaurarEstabelecimentosDemonstracao(): Estabelecimento[] {
  salvarLista(CHAVE, ESTABELECIMENTOS_SEED);
  return ESTABELECIMENTOS_SEED;
}
