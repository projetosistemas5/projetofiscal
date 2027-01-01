import type { Estabelecimento, EstabelecimentoFormValues } from "@/lib/cadastros/types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { ESTABELECIMENTOS_SEED, EMPRESAS_SEED } from "@/lib/cadastros/seed";
import { somenteDigitos } from "@/lib/cadastros/validacaoCnpj";

const CHAVE = "motor-fiscal:admin:estabelecimentos:v1";

/**
 * Registro persistido no formato ANTERIOR a reestruturacao arquitetural
 * (tinha empresaId em vez de razaoSocial propria). So existe em
 * localStorage de navegadores que ja usaram o painel antes desta mudanca.
 */
interface EstabelecimentoFormatoAntigo extends Omit<Estabelecimento, "razaoSocial"> {
  empresaId?: string;
  razaoSocial?: string;
}

/**
 * Migracao local, unica: preenche `razaoSocial` em registros que ainda
 * estao no formato antigo (com `empresaId`, sem `razaoSocial` propria),
 * usando a razao social da empresa legada correspondente (EMPRESAS_SEED)
 * como melhor aproximacao disponivel. Nao ha chamada de rede nem migracao
 * de banco real envolvida - e so um ajuste do localStorage do navegador.
 */
function migrarParaEstabelecimentoIndependente(lista: EstabelecimentoFormatoAntigo[]): {
  lista: Estabelecimento[];
  alterou: boolean;
} {
  let alterou = false;
  const migrada = lista.map((item) => {
    if (typeof item.razaoSocial === "string" && item.razaoSocial.trim() !== "") {
      const { empresaId: _empresaId, ...resto } = item;
      return resto as Estabelecimento;
    }
    alterou = true;
    const empresaLegada = EMPRESAS_SEED.find((e) => e.id === item.empresaId);
    const { empresaId: _empresaId, ...resto } = item;
    return { ...resto, razaoSocial: empresaLegada?.razaoSocial ?? item.nomeFantasia } as Estabelecimento;
  });
  return { lista: migrada, alterou };
}

function carregar(): Estabelecimento[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, ESTABELECIMENTOS_SEED);
    return ESTABELECIMENTOS_SEED;
  }
  const bruta = lerLista<EstabelecimentoFormatoAntigo>(CHAVE);
  const { lista, alterou } = migrarParaEstabelecimentoIndependente(bruta);
  if (alterou) salvarLista(CHAVE, lista);
  return lista;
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
