import type { SerieNumeracao, SituacaoSerie } from "./types";
import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { SERIES_SEED } from "./seed";

const CHAVE = "motor-fiscal:admin:series:v1";

function carregarTodos(): SerieNumeracao[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, SERIES_SEED);
    return SERIES_SEED;
  }
  return lerLista<SerieNumeracao>(CHAVE);
}

export function listarSeriesPorEstabelecimento(estabelecimentoId: string): SerieNumeracao[] {
  return carregarTodos().filter((s) => s.estabelecimentoId === estabelecimentoId);
}

export function buscarSerie(estabelecimentoId: string, ambiente: AmbienteFiscalConfig): SerieNumeracao | null {
  return listarSeriesPorEstabelecimento(estabelecimentoId).find((s) => s.ambiente === ambiente) ?? null;
}

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `serie-${Date.now()}`;
}

/**
 * Upsert por (estabelecimentoId, ambiente) - cada ambiente tem no maximo uma
 * serie configurada aqui. NAO controla numeracao real: isso continua sendo
 * responsabilidade exclusiva do motor fiscal (apps/fiscal-api), que ja possui
 * seu proprio mecanismo de numeracao atomica e recuperacao de orfas (Etapas
 * 5.x). Este formulario so representa visualmente o que o motor fiscal
 * deveria assumir como ponto de partida quando a integracao real existir.
 */
export function salvarSerie(
  estabelecimentoId: string,
  ambiente: AmbienteFiscalConfig,
  dados: { serie: string; proximoNumero: number; ultimoNumeroUtilizado: number | null; situacao: SituacaoSerie },
): SerieNumeracao {
  const todos = carregarTodos();
  const existente = todos.find((s) => s.estabelecimentoId === estabelecimentoId && s.ambiente === ambiente);
  const registro: SerieNumeracao = {
    id: existente?.id ?? gerarId(),
    estabelecimentoId,
    ambiente,
    serie: dados.serie,
    proximoNumero: dados.proximoNumero,
    ultimoNumeroUtilizado: dados.ultimoNumeroUtilizado,
    situacao: dados.situacao,
  };
  const resto = todos.filter((s) => !(s.estabelecimentoId === estabelecimentoId && s.ambiente === ambiente));
  salvarLista(CHAVE, [...resto, registro]);
  return registro;
}

export function restaurarSeriesDemonstracao(): SerieNumeracao[] {
  salvarLista(CHAVE, SERIES_SEED);
  return SERIES_SEED;
}

/** Restaura so as series DESTE estabelecimento ao estado de seed, sem afetar os demais. */
export function restaurarSeriesDoEstabelecimento(estabelecimentoId: string): SerieNumeracao[] {
  const semEsteEstabelecimento = carregarTodos().filter((s) => s.estabelecimentoId !== estabelecimentoId);
  const seedDoEstabelecimento = SERIES_SEED.filter((s) => s.estabelecimentoId === estabelecimentoId);
  salvarLista(CHAVE, [...semEsteEstabelecimento, ...seedDoEstabelecimento]);
  return seedDoEstabelecimento;
}
