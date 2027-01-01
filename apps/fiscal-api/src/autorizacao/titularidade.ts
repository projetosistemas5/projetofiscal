/**
 * Titularidade tecnica (Etapa 6) - versao backend/SQL, DB-backed, do mesmo
 * conceito ja aprovado e implementado no painel administrativo
 * (apps/admin/src/lib/gruposEmpresariais/titularidade.ts). Porta a MESMA
 * regra para quem consulta o banco real (Postgres/pg-mem) em vez de
 * localStorage - nunca uma regra nova.
 *
 * - Estabelecimento sem grupo (`grupo_empresarial_id` NULL) e sua PROPRIA
 *   titular (titularidade independente).
 * - Estabelecimento integrante de um grupo compartilha a titularidade
 *   ADMINISTRATIVA do grupo - a controladora (`estabelecimento_controlador_id`)
 *   e so uma referencia informativa, nunca usada para decidir acesso (mesma
 *   nota de seguranca do arquivo original: trocar a controladora nunca muda
 *   quem tem acesso).
 */
import type { PgLike } from "@motor-fiscal/database";

export type Titularidade =
  | { tipo: "estabelecimento_independente"; estabelecimentoId: string }
  | {
      tipo: "grupo_empresarial";
      grupoEmpresarialId: string;
      situacaoGrupo: "ativo" | "arquivado";
      estabelecimentoControladorId: string | null;
    };

/** Retorna null apenas se o proprio estabelecimento nao existir. */
export async function resolverTitularidade(
  db: PgLike,
  estabelecimentoId: string,
): Promise<Titularidade | null> {
  const r = await db.query<{ id: string; grupo_empresarial_id: string | null }>(
    `SELECT id, grupo_empresarial_id FROM estabelecimentos WHERE id = $1`,
    [estabelecimentoId],
  );
  const estabelecimento = r.rows[0];
  if (!estabelecimento) return null;

  if (!estabelecimento.grupo_empresarial_id) {
    return { tipo: "estabelecimento_independente", estabelecimentoId };
  }

  const rGrupo = await db.query<{
    id: string;
    situacao: "ativo" | "arquivado";
    estabelecimento_controlador_id: string | null;
  }>(
    `SELECT id, situacao, estabelecimento_controlador_id FROM grupos_empresariais WHERE id = $1`,
    [estabelecimento.grupo_empresarial_id],
  );
  const grupo = rGrupo.rows[0];
  if (!grupo) {
    // Vinculo orfao (nunca deveria acontecer via fluxo normal) - mesmo
    // fallback seguro ja usado no painel: trata como independente, nunca quebra.
    return { tipo: "estabelecimento_independente", estabelecimentoId };
  }

  return {
    tipo: "grupo_empresarial",
    grupoEmpresarialId: grupo.id,
    situacaoGrupo: grupo.situacao,
    estabelecimentoControladorId: grupo.estabelecimento_controlador_id,
  };
}
