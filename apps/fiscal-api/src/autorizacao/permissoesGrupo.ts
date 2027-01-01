/**
 * Permissoes de grupo empresarial (Etapa 6) - versao backend/SQL do mesmo
 * conceito ja aprovado em
 * apps/admin/src/lib/gruposEmpresariais/permissoesGrupo.ts: a controladora
 * configura, por OPERACAO, um padrao para todos os integrantes do grupo - e
 * cada estabelecimento pode ter uma EXCECAO individual que prevalece sobre
 * esse padrao (nos dois sentidos).
 */
import type { PgLike } from "@motor-fiscal/database";
import type { OperacaoProtegida } from "@motor-fiscal/shared";

/**
 * null = operacao ainda NAO configurada para este grupo - ver
 * PERMITIDO_SE_NAO_CONFIGURADO em avaliacao.ts para a politica segura
 * adotada quando isso acontece.
 */
export async function permissaoPadraoDoGrupo(
  db: PgLike,
  grupoEmpresarialId: string,
  operacao: OperacaoProtegida,
): Promise<boolean | null> {
  const r = await db.query<{ permitido: boolean }>(
    `SELECT permitido FROM permissoes_padrao_grupo WHERE grupo_empresarial_id = $1 AND operacao = $2`,
    [grupoEmpresarialId, operacao],
  );
  return r.rows[0] ? r.rows[0].permitido : null;
}

export interface ExcecaoPermissaoEstabelecimento {
  permitido: boolean;
}

export async function excecaoDoEstabelecimento(
  db: PgLike,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): Promise<ExcecaoPermissaoEstabelecimento | null> {
  const r = await db.query<{ permitido: boolean }>(
    `SELECT permitido FROM excecoes_permissao_estabelecimento WHERE estabelecimento_id = $1 AND operacao = $2`,
    [estabelecimentoId, operacao],
  );
  return r.rows[0] ? { permitido: r.rows[0].permitido } : null;
}

/**
 * Define (ou atualiza) o padrao do grupo para uma operacao - idempotente por
 * (grupo, operacao). Usada por mecanismos administrativos internos (nunca
 * exposta em /v1 - gestao de permissoes de grupo continua sendo tela do
 * painel, fora do escopo desta etapa).
 */
export async function definirPermissaoPadraoDoGrupo(
  db: PgLike,
  grupoEmpresarialId: string,
  operacao: OperacaoProtegida,
  permitido: boolean,
): Promise<void> {
  await db.query(
    `INSERT INTO permissoes_padrao_grupo (grupo_empresarial_id, operacao, permitido, atualizado_em)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (grupo_empresarial_id, operacao)
     DO UPDATE SET permitido = EXCLUDED.permitido, atualizado_em = now()`,
    [grupoEmpresarialId, operacao, permitido],
  );
}

/** Idem, para a excecao individual de um estabelecimento. */
export async function definirExcecaoDoEstabelecimento(
  db: PgLike,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
  permitido: boolean,
): Promise<void> {
  await db.query(
    `INSERT INTO excecoes_permissao_estabelecimento (estabelecimento_id, operacao, permitido, criado_em, atualizado_em)
     VALUES ($1, $2, $3, now(), now())
     ON CONFLICT (estabelecimento_id, operacao)
     DO UPDATE SET permitido = EXCLUDED.permitido, atualizado_em = now()`,
    [estabelecimentoId, operacao, permitido],
  );
}
