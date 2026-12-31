import type { Empresa, EmpresaFormValues } from "@/lib/cadastros/types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { EMPRESAS_SEED } from "@/lib/cadastros/seed";

const CHAVE = "motor-fiscal:admin:empresas:v1";

/** So semeia dados de demonstracao na primeira vez (chave nunca gravada antes) - nunca reaparece depois de o usuario editar/zerar a lista. */
function carregar(): Empresa[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, EMPRESAS_SEED);
    return EMPRESAS_SEED;
  }
  return lerLista<Empresa>(CHAVE);
}

export class EmpresaNaoEncontradaError extends Error {
  constructor(id: string) {
    super(`Empresa ${id} não encontrada.`);
    this.name = "EmpresaNaoEncontradaError";
  }
}

export function listarEmpresas(): Empresa[] {
  return carregar();
}

export function buscarEmpresaPorId(id: string): Empresa | null {
  return carregar().find((e) => e.id === id) ?? null;
}

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `emp-${Date.now()}`;
}

export function criarEmpresa(valores: EmpresaFormValues): Empresa {
  const agora = new Date().toISOString();
  const empresa: Empresa = { ...valores, id: gerarId(), criadoEm: agora, atualizadoEm: agora };
  const lista = carregar();
  salvarLista(CHAVE, [...lista, empresa]);
  return empresa;
}

export function atualizarEmpresa(id: string, valores: EmpresaFormValues): Empresa {
  const lista = carregar();
  const indice = lista.findIndex((e) => e.id === id);
  if (indice === -1) throw new EmpresaNaoEncontradaError(id);

  const atualizada: Empresa = { ...lista[indice], ...valores, atualizadoEm: new Date().toISOString() };
  const nova = [...lista];
  nova[indice] = atualizada;
  salvarLista(CHAVE, nova);
  return atualizada;
}

function alterarSituacao(id: string, situacao: Empresa["situacao"]): Empresa {
  const lista = carregar();
  const indice = lista.findIndex((e) => e.id === id);
  if (indice === -1) throw new EmpresaNaoEncontradaError(id);

  const atualizada: Empresa = { ...lista[indice], situacao, atualizadoEm: new Date().toISOString() };
  const nova = [...lista];
  nova[indice] = atualizada;
  salvarLista(CHAVE, nova);
  return atualizada;
}

export function inativarEmpresa(id: string): Empresa {
  return alterarSituacao(id, "inativo");
}

export function ativarEmpresa(id: string): Empresa {
  return alterarSituacao(id, "ativo");
}

/** Restaura a lista para os dados de demonstracao originais (Etapa 2 - facilita testar/demonstrar). */
export function restaurarEmpresasDemonstracao(): Empresa[] {
  salvarLista(CHAVE, EMPRESAS_SEED);
  return EMPRESAS_SEED;
}
