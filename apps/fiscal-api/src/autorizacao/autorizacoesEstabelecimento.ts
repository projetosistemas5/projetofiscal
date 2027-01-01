/**
 * Autorizacao individual sistema comercial <-> estabelecimento (Etapa 6,
 * secao 5 do pedido). Espelha exatamente o conceito ja modelado no painel
 * (apps/admin/src/lib/sistemasComerciais/types.ts, AutorizacaoEstabelecimento),
 * agora persistido de verdade (supabase/migrations/0008,
 * tabela autorizacoes_estabelecimento).
 *
 * A gestao (conceder/revogar) e sempre administrativa - nunca exposta como
 * endpoint de /v1 (secao 5: "nao sera por requisicoes comuns do sistema
 * comercial"). Como nao existe autenticacao de usuario administrativo nesta
 * etapa (secao 4: "nao implemente autenticacao de usuarios administrativos"),
 * estas funcoes sao de uso interno (scripts, seed de testes, e futuramente o
 * painel) - a propria ausencia de um endpoint HTTP para elas e o que impede
 * "um sistema comercial conceder autorizacao a si proprio" (secao 5): nao ha
 * nenhum caminho de requisicao autenticada por API Key que chegue aqui.
 */
import type { PgLike } from "@motor-fiscal/database";

export class SistemaComercialTitularidadeNaoResolvidaError extends Error {
  constructor(sistemaComercialId: string) {
    super(
      `Sistema comercial ${sistemaComercialId} nao tem titularidade resolvida ` +
        "(titular_id nulo) - nao e possivel conceder autorizacao antes disso.",
    );
    this.name = "SistemaComercialTitularidadeNaoResolvidaError";
  }
}

/**
 * Concede (ou reativa) a autorizacao - idempotente por (sistema, estabelecimento).
 * Valida a titularidade do sistema comercial antes de conceder (secao 5):
 * um sistema comercial com titular_id ainda nao resolvido (ambiguo - ver
 * migration 0007) nunca pode receber uma nova autorizacao.
 */
export async function concederAutorizacao(
  db: PgLike,
  sistemaComercialId: string,
  estabelecimentoId: string,
): Promise<void> {
  const sistema = await db.query<{ titular_id: string | null }>(
    `SELECT titular_id FROM sistemas_comerciais WHERE id = $1`,
    [sistemaComercialId],
  );
  if (!sistema.rows[0]) {
    throw new Error(`Sistema comercial ${sistemaComercialId} nao encontrado.`);
  }
  if (sistema.rows[0].titular_id === null) {
    throw new SistemaComercialTitularidadeNaoResolvidaError(sistemaComercialId);
  }

  await db.query(
    `INSERT INTO autorizacoes_estabelecimento (sistema_comercial_id, estabelecimento_id, situacao, autorizado_em, revogado_em)
     VALUES ($1, $2, 'autorizado', now(), NULL)
     ON CONFLICT (sistema_comercial_id, estabelecimento_id)
     DO UPDATE SET situacao = 'autorizado', autorizado_em = now(), revogado_em = NULL`,
    [sistemaComercialId, estabelecimentoId],
  );
}

export async function revogarAutorizacao(
  db: PgLike,
  sistemaComercialId: string,
  estabelecimentoId: string,
): Promise<void> {
  await db.query(
    `UPDATE autorizacoes_estabelecimento SET situacao = 'revogado', revogado_em = now()
     WHERE sistema_comercial_id = $1 AND estabelecimento_id = $2`,
    [sistemaComercialId, estabelecimentoId],
  );
}

export interface AutorizacaoEstabelecimento {
  situacao: "autorizado" | "revogado";
}

export async function buscarAutorizacao(
  db: PgLike,
  sistemaComercialId: string,
  estabelecimentoId: string,
): Promise<AutorizacaoEstabelecimento | null> {
  const r = await db.query<{ situacao: "autorizado" | "revogado" }>(
    `SELECT situacao FROM autorizacoes_estabelecimento WHERE sistema_comercial_id = $1 AND estabelecimento_id = $2`,
    [sistemaComercialId, estabelecimentoId],
  );
  return r.rows[0] ?? null;
}

/** Todos os estabelecimentos atualmente autorizados (situacao = 'autorizado') para um sistema comercial. */
export async function listarEstabelecimentosAutorizados(
  db: PgLike,
  sistemaComercialId: string,
): Promise<string[]> {
  const r = await db.query<{ estabelecimento_id: string }>(
    `SELECT estabelecimento_id FROM autorizacoes_estabelecimento
     WHERE sistema_comercial_id = $1 AND situacao = 'autorizado'`,
    [sistemaComercialId],
  );
  return r.rows.map((row) => row.estabelecimento_id);
}
