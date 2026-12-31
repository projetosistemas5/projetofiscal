import type { PermissaoSistema, SistemaComercial, SistemaComercialFormValues } from "./types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { SISTEMAS_COMERCIAIS_SEED } from "./seed";

const CHAVE = "motor-fiscal:admin:sistemas-comerciais:v1";

function carregar(): SistemaComercial[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, SISTEMAS_COMERCIAIS_SEED);
    return SISTEMAS_COMERCIAIS_SEED;
  }
  return lerLista<SistemaComercial>(CHAVE);
}

export class SistemaComercialNaoEncontradoError extends Error {
  constructor(id: string) {
    super(`Sistema comercial ${id} não encontrado.`);
    this.name = "SistemaComercialNaoEncontradoError";
  }
}

export class IdentificadorJaCadastradoError extends Error {
  constructor() {
    super("Já existe um sistema comercial cadastrado com este identificador interno.");
    this.name = "IdentificadorJaCadastradoError";
  }
}

export function listarSistemasComerciais(): SistemaComercial[] {
  return carregar();
}

export function buscarSistemaComercialPorId(id: string): SistemaComercial | null {
  return carregar().find((s) => s.id === id) ?? null;
}

export function identificadorJaUtilizado(identificadorInterno: string, ignorarId?: string): boolean {
  const normalizado = identificadorInterno.trim().toLowerCase();
  return carregar().some((s) => s.id !== ignorarId && s.identificadorInterno === normalizado);
}

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `sistema-${Date.now()}`;
}

export function criarSistemaComercial(valores: SistemaComercialFormValues): SistemaComercial {
  if (identificadorJaUtilizado(valores.identificadorInterno)) throw new IdentificadorJaCadastradoError();

  const agora = new Date().toISOString();
  const sistema: SistemaComercial = {
    ...valores,
    id: gerarId(),
    situacaoIntegracao: "pendente",
    ultimaAtividadeEm: null,
    permissoes: [],
    criadoEm: agora,
    atualizadoEm: agora,
  };
  salvarLista(CHAVE, [...carregar(), sistema]);
  return sistema;
}

export function atualizarSistemaComercial(id: string, valores: SistemaComercialFormValues): SistemaComercial {
  if (identificadorJaUtilizado(valores.identificadorInterno, id)) throw new IdentificadorJaCadastradoError();

  const lista = carregar();
  const indice = lista.findIndex((s) => s.id === id);
  if (indice === -1) throw new SistemaComercialNaoEncontradoError(id);

  const atualizado: SistemaComercial = { ...lista[indice], ...valores, atualizadoEm: new Date().toISOString() };
  const nova = [...lista];
  nova[indice] = atualizado;
  salvarLista(CHAVE, nova);
  return atualizado;
}

function salvarParcial(id: string, parcial: Partial<SistemaComercial>): SistemaComercial {
  const lista = carregar();
  const indice = lista.findIndex((s) => s.id === id);
  if (indice === -1) throw new SistemaComercialNaoEncontradoError(id);

  const atualizado: SistemaComercial = { ...lista[indice], ...parcial, atualizadoEm: new Date().toISOString() };
  const nova = [...lista];
  nova[indice] = atualizado;
  salvarLista(CHAVE, nova);
  return atualizado;
}

export function inativarSistemaComercial(id: string): SistemaComercial {
  return salvarParcial(id, { situacao: "inativo" });
}

export function ativarSistemaComercial(id: string): SistemaComercial {
  return salvarParcial(id, { situacao: "ativo" });
}

/** "Configuração da API" (secao 7 do pedido) - so os campos genuinamente novos; o restante ja pertence ao proprio sistema. */
export function atualizarConfiguracaoApi(
  id: string,
  dados: { urlBaseApi?: string; situacaoIntegracao: SistemaComercial["situacaoIntegracao"] },
): SistemaComercial {
  return salvarParcial(id, dados);
}

export function atualizarPermissoes(id: string, permissoes: PermissaoSistema[]): SistemaComercial {
  return salvarParcial(id, { permissoes });
}

export function restaurarSistemasComerciaisDemonstracao(): SistemaComercial[] {
  salvarLista(CHAVE, SISTEMAS_COMERCIAIS_SEED);
  return SISTEMAS_COMERCIAIS_SEED;
}
