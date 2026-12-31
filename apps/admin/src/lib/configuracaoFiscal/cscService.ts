import type { ConfiguracaoCsc, SituacaoCsc } from "./types";
import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { CSC_SEED } from "./seed";

const CHAVE = "motor-fiscal:admin:csc:v1";

function carregarTodos(): ConfiguracaoCsc[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, CSC_SEED);
    return CSC_SEED;
  }
  return lerLista<ConfiguracaoCsc>(CHAVE);
}

export function listarCscPorEstabelecimento(estabelecimentoId: string): ConfiguracaoCsc[] {
  return carregarTodos().filter((c) => c.estabelecimentoId === estabelecimentoId);
}

export function buscarCsc(estabelecimentoId: string, ambiente: AmbienteFiscalConfig): ConfiguracaoCsc | null {
  return listarCscPorEstabelecimento(estabelecimentoId).find((c) => c.ambiente === ambiente) ?? null;
}

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `csc-${Date.now()}`;
}

/** Upsert por (estabelecimentoId, ambiente) - cada ambiente tem no maximo uma configuracao de CSC. */
export function salvarCsc(
  estabelecimentoId: string,
  ambiente: AmbienteFiscalConfig,
  dados: { identificacao: string; tokenDemonstracao: string; situacao: SituacaoCsc },
): ConfiguracaoCsc {
  const todos = carregarTodos();
  const existente = todos.find((c) => c.estabelecimentoId === estabelecimentoId && c.ambiente === ambiente);
  const registro: ConfiguracaoCsc = {
    id: existente?.id ?? gerarId(),
    estabelecimentoId,
    ambiente,
    identificacao: dados.identificacao,
    tokenDemonstracao: dados.tokenDemonstracao,
    situacao: dados.situacao,
    dataCadastro: existente?.dataCadastro ?? new Date().toISOString(),
  };
  const resto = todos.filter((c) => !(c.estabelecimentoId === estabelecimentoId && c.ambiente === ambiente));
  salvarLista(CHAVE, [...resto, registro]);
  return registro;
}

export function restaurarCscDemonstracao(): ConfiguracaoCsc[] {
  salvarLista(CHAVE, CSC_SEED);
  return CSC_SEED;
}

/** Restaura so os CSCs DESTE estabelecimento ao estado de seed, sem afetar os demais. */
export function restaurarCscDoEstabelecimento(estabelecimentoId: string): ConfiguracaoCsc[] {
  const semEsteEstabelecimento = carregarTodos().filter((c) => c.estabelecimentoId !== estabelecimentoId);
  const seedDoEstabelecimento = CSC_SEED.filter((c) => c.estabelecimentoId === estabelecimentoId);
  salvarLista(CHAVE, [...semEsteEstabelecimento, ...seedDoEstabelecimento]);
  return seedDoEstabelecimento;
}
