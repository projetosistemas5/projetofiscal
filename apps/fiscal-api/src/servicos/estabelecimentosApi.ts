/**
 * Servicos dos endpoints GET /v1/estabelecimentos e
 * GET /v1/estabelecimentos/:id/configuracao (Etapa 6).
 */
import type { PgLike } from "@motor-fiscal/database";
import { avaliarPermissaoOperacionalSistemaComercial } from "../autorizacao/avaliacao.js";
import { listarEstabelecimentosAutorizados } from "../autorizacao/autorizacoesEstabelecimento.js";

export interface EstabelecimentoAcessivel {
  id: string;
  razaoSocial: string | null;
  cnpj: string;
  uf: string;
}

/**
 * Lista os estabelecimentos que o sistema comercial pode efetivamente
 * acessar: autorizado individualmente (tabela autorizacoes_estabelecimento)
 * E com a operacao 'consultar_estabelecimentos_autorizados' permitida pela
 * politica do proprio estabelecimento (Eixo A) - mesma avaliacao de duas
 * pernas usada em qualquer outra operacao, nunca um caminho paralelo.
 */
export async function listarEstabelecimentosAcessiveis(
  db: PgLike,
  sistemaComercialId: string,
): Promise<EstabelecimentoAcessivel[]> {
  const idsAutorizados = await listarEstabelecimentosAutorizados(db, sistemaComercialId);
  if (idsAutorizados.length === 0) return [];

  const resultado: EstabelecimentoAcessivel[] = [];
  for (const estabelecimentoId of idsAutorizados) {
    const avaliacao = await avaliarPermissaoOperacionalSistemaComercial(
      db,
      sistemaComercialId,
      estabelecimentoId,
      "consultar_estabelecimentos_autorizados",
    );
    if (!avaliacao.permitido) continue;

    const r = await db.query<{ id: string; razao_social: string | null; cnpj: string; uf: string }>(
      `SELECT id, razao_social, cnpj, uf FROM estabelecimentos WHERE id = $1`,
      [estabelecimentoId],
    );
    const e = r.rows[0];
    if (e) {
      resultado.push({ id: e.id, razaoSocial: e.razao_social, cnpj: e.cnpj, uf: e.uf });
    }
  }
  return resultado;
}

export interface ConfiguracaoFiscalApi {
  estabelecimentoId: string;
  versaoQrcode: string;
  ambienteAtivo: string;
  seriePadrao: number;
}

export async function consultarConfiguracaoFiscal(
  db: PgLike,
  estabelecimentoId: string,
): Promise<ConfiguracaoFiscalApi | null> {
  const r = await db.query<{
    estabelecimento_id: string;
    versao_qrcode: string;
    ambiente_ativo: string;
    serie_padrao: number;
  }>(
    `SELECT estabelecimento_id, versao_qrcode, ambiente_ativo, serie_padrao
     FROM configuracoes_fiscais WHERE estabelecimento_id = $1`,
    [estabelecimentoId],
  );
  const c = r.rows[0];
  if (!c) return null;
  return {
    estabelecimentoId: c.estabelecimento_id,
    versaoQrcode: c.versao_qrcode,
    ambienteAtivo: c.ambiente_ativo,
    seriePadrao: c.serie_padrao,
  };
}
