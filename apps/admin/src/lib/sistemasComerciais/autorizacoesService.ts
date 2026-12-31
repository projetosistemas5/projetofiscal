import type { AutorizacaoEstabelecimento } from "./types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { AUTORIZACOES_SEED } from "./seed";

const CHAVE = "motor-fiscal:admin:autorizacoes-estabelecimentos:v1";

function carregar(): AutorizacaoEstabelecimento[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, AUTORIZACOES_SEED);
    return AUTORIZACOES_SEED;
  }
  return lerLista<AutorizacaoEstabelecimento>(CHAVE);
}

export function listarAutorizacoesPorSistema(sistemaComercialId: string): AutorizacaoEstabelecimento[] {
  return carregar().filter((a) => a.sistemaComercialId === sistemaComercialId);
}

export function buscarAutorizacao(sistemaComercialId: string, estabelecimentoId: string): AutorizacaoEstabelecimento | null {
  return (
    listarAutorizacoesPorSistema(sistemaComercialId).find((a) => a.estabelecimentoId === estabelecimentoId) ?? null
  );
}

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `autorizacao-${Date.now()}`;
}

/** Upsert por (sistemaComercialId, estabelecimentoId) - autorizar um estabelecimento ja revogado reativa o mesmo registro. */
export function autorizarEstabelecimento(sistemaComercialId: string, estabelecimentoId: string): AutorizacaoEstabelecimento {
  const todos = carregar();
  const existente = todos.find((a) => a.sistemaComercialId === sistemaComercialId && a.estabelecimentoId === estabelecimentoId);
  const registro: AutorizacaoEstabelecimento = {
    id: existente?.id ?? gerarId(),
    sistemaComercialId,
    estabelecimentoId,
    situacao: "autorizado",
    autorizadoEm: new Date().toISOString(),
    revogadoEm: null,
  };
  const resto = todos.filter((a) => !(a.sistemaComercialId === sistemaComercialId && a.estabelecimentoId === estabelecimentoId));
  salvarLista(CHAVE, [...resto, registro]);
  return registro;
}

export function revogarAutorizacao(sistemaComercialId: string, estabelecimentoId: string): AutorizacaoEstabelecimento | null {
  const todos = carregar();
  const existente = todos.find((a) => a.sistemaComercialId === sistemaComercialId && a.estabelecimentoId === estabelecimentoId);
  if (!existente) return null;

  const atualizado: AutorizacaoEstabelecimento = { ...existente, situacao: "revogado", revogadoEm: new Date().toISOString() };
  const resto = todos.filter((a) => !(a.sistemaComercialId === sistemaComercialId && a.estabelecimentoId === estabelecimentoId));
  salvarLista(CHAVE, [...resto, atualizado]);
  return atualizado;
}

export function restaurarAutorizacoesDoSistema(sistemaComercialId: string): AutorizacaoEstabelecimento[] {
  const semEsteSistema = carregar().filter((a) => a.sistemaComercialId !== sistemaComercialId);
  const seedDoSistema = AUTORIZACOES_SEED.filter((a) => a.sistemaComercialId === sistemaComercialId);
  salvarLista(CHAVE, [...semEsteSistema, ...seedDoSistema]);
  return seedDoSistema;
}
