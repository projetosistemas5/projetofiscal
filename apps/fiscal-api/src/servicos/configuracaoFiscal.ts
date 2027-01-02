/**
 * Consulta e atualizacao da configuracao fiscal de um estabelecimento - Etapa 3, secao 8.
 *
 * Nao duplica controle de numeracao: `numeracao_controle` (incrementada exclusivamente por
 * obterProximoNumeroAtomico, em numeracao.ts) nunca e escrita aqui. A independencia de
 * numeracao por ambiente ja existe estruturalmente desde a migration 0001 (chave primaria
 * composta `(serie_id, ambiente)` em numeracao_controle) - este servico so LE esses dados
 * para exibir a situacao atual, nunca os altera.
 *
 * `seriePadrao` só pode ser definida para uma serie que ja existe (tabela `series`) para o
 * mesmo estabelecimento - nunca cria uma serie nova aqui nem aceita um numero arbitrario.
 */
import type { PgLike } from "@motor-fiscal/database";

export type Ambiente = "homologacao" | "producao";

export class SerieInexistenteError extends Error {
  constructor(estabelecimentoId: string, serie: number) {
    super(`A serie ${serie} nao esta cadastrada para o estabelecimento ${estabelecimentoId}.`);
    this.name = "SerieInexistenteError";
  }
}

export interface NumeracaoPorAmbiente {
  ambiente: Ambiente;
  ultimoNumero: number;
}

export interface SerieComNumeracao {
  serieId: string;
  modelo: string;
  serie: number;
  numeracao: NumeracaoPorAmbiente[];
}

export interface ConfiguracaoFiscalCompleta {
  estabelecimentoId: string;
  uf: string;
  inscricaoEstadual: string;
  regimeTributario: number;
  versaoQrcode: "2.00" | "3.00";
  ambienteAtivo: Ambiente;
  seriePadrao: number;
  series: SerieComNumeracao[];
}

interface LinhaBase {
  estabelecimento_id: string;
  uf: string;
  inscricao_estadual: string;
  regime_tributario: number;
  versao_qrcode: "2.00" | "3.00";
  ambiente_ativo: Ambiente;
  serie_padrao: number;
}

interface LinhaSerieNumeracao {
  serie_id: string;
  modelo: string;
  serie: number;
  ambiente: Ambiente | null;
  ultimo_numero: string | null;
}

export async function consultarConfiguracaoFiscal(
  db: PgLike,
  estabelecimentoId: string,
): Promise<ConfiguracaoFiscalCompleta | null> {
  const base = await db.query<LinhaBase>(
    `SELECT e.id AS estabelecimento_id, e.uf, e.inscricao_estadual, emp.regime_tributario,
            cf.versao_qrcode, cf.ambiente_ativo, cf.serie_padrao
       FROM estabelecimentos e
       JOIN empresas emp ON emp.id = e.empresa_id
       JOIN configuracoes_fiscais cf ON cf.estabelecimento_id = e.id
      WHERE e.id = $1`,
    [estabelecimentoId],
  );
  const linhaBase = base.rows[0];
  if (!linhaBase) {
    return null;
  }

  const seriesComNumeracao = await db.query<LinhaSerieNumeracao>(
    `SELECT s.id AS serie_id, s.modelo, s.serie, nc.ambiente, nc.ultimo_numero
       FROM series s
       LEFT JOIN numeracao_controle nc ON nc.serie_id = s.id
      WHERE s.estabelecimento_id = $1
      ORDER BY s.serie, nc.ambiente`,
    [estabelecimentoId],
  );

  const seriesPorId = new Map<string, SerieComNumeracao>();
  for (const linha of seriesComNumeracao.rows) {
    let serieAtual = seriesPorId.get(linha.serie_id);
    if (!serieAtual) {
      serieAtual = { serieId: linha.serie_id, modelo: linha.modelo, serie: linha.serie, numeracao: [] };
      seriesPorId.set(linha.serie_id, serieAtual);
    }
    if (linha.ambiente) {
      serieAtual.numeracao.push({ ambiente: linha.ambiente, ultimoNumero: Number(linha.ultimo_numero ?? 0) });
    }
  }

  return {
    estabelecimentoId: linhaBase.estabelecimento_id,
    uf: linhaBase.uf,
    inscricaoEstadual: linhaBase.inscricao_estadual,
    regimeTributario: linhaBase.regime_tributario,
    versaoQrcode: linhaBase.versao_qrcode,
    ambienteAtivo: linhaBase.ambiente_ativo,
    seriePadrao: linhaBase.serie_padrao,
    series: [...seriesPorId.values()],
  };
}

export interface AtualizarConfiguracaoFiscalEntrada {
  versaoQrcode?: "2.00" | "3.00";
  ambienteAtivo?: Ambiente;
  seriePadrao?: number;
}

export async function atualizarConfiguracaoFiscal(
  db: PgLike,
  estabelecimentoId: string,
  alteracoes: AtualizarConfiguracaoFiscalEntrada,
): Promise<ConfiguracaoFiscalCompleta> {
  if (alteracoes.seriePadrao !== undefined) {
    const serieExiste = await db.query(
      `SELECT 1 FROM series WHERE estabelecimento_id = $1 AND modelo = '65' AND serie = $2`,
      [estabelecimentoId, alteracoes.seriePadrao],
    );
    if (serieExiste.rows.length === 0) {
      throw new SerieInexistenteError(estabelecimentoId, alteracoes.seriePadrao);
    }
  }

  const campos: string[] = [];
  const valores: unknown[] = [];
  let indice = 1;
  if (alteracoes.versaoQrcode !== undefined) {
    campos.push(`versao_qrcode = $${++indice}`);
    valores.push(alteracoes.versaoQrcode);
  }
  if (alteracoes.ambienteAtivo !== undefined) {
    campos.push(`ambiente_ativo = $${++indice}`);
    valores.push(alteracoes.ambienteAtivo);
  }
  if (alteracoes.seriePadrao !== undefined) {
    campos.push(`serie_padrao = $${++indice}`);
    valores.push(alteracoes.seriePadrao);
  }

  if (campos.length > 0) {
    await db.query(
      `UPDATE configuracoes_fiscais SET ${campos.join(", ")} WHERE estabelecimento_id = $1`,
      [estabelecimentoId, ...valores],
    );
  }

  const atualizada = await consultarConfiguracaoFiscal(db, estabelecimentoId);
  if (!atualizada) {
    throw new Error(`Estabelecimento ${estabelecimentoId} nao possui configuracao fiscal cadastrada.`);
  }
  return atualizada;
}
