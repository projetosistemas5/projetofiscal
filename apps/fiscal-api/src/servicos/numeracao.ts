/**
 * Incremento atomico de numeracao (Etapa 5.5, cenario G - concorrencia).
 *
 * IMPORTANTE (ver docs/ETAPA_5_5_SIMULACAO_FISCAL.md secao 3.1): o pg-mem e
 * single-threaded e NAO bloqueia linhas de verdade com FOR UPDATE - este
 * codigo usa a mesma estrutura de transacao + FOR UPDATE que seria usada
 * contra Postgres real (LEVANTAMENTO_TECNICO.md secao 8, item "numeracao
 * atomica"), mas o teste de concorrencia aqui comprova so a logica da
 * aplicacao (idempotencia, unicidade), NUNCA o comportamento real de lock
 * sob concorrencia - isso precisa ser repetido contra Postgres real antes da
 * Etapa 7.
 */
import type { PgLike, PgClientLike } from "@motor-fiscal/database";

export interface ProximoNumero {
  numero: number;
}

export async function obterProximoNumeroAtomico(
  db: PgLike,
  serieId: string,
  ambiente: "simulacao",
): Promise<ProximoNumero> {
  const client: PgClientLike = await db.connect();
  try {
    await client.query("BEGIN");
    const atual = await client.query<{ ultimo_numero: string }>(
      `SELECT ultimo_numero FROM numeracao_controle WHERE serie_id = $1 AND ambiente = $2 FOR UPDATE`,
      [serieId, ambiente],
    );
    if (atual.rows.length === 0) {
      throw new Error(
        `Nenhuma linha de numeracao_controle para serie_id=${serieId} ambiente=${ambiente} - crie a serie antes de emitir.`,
      );
    }
    const proximo = Number(atual.rows[0].ultimo_numero) + 1;
    await client.query(
      `UPDATE numeracao_controle SET ultimo_numero = $1 WHERE serie_id = $2 AND ambiente = $3`,
      [proximo, serieId, ambiente],
    );
    await client.query("COMMIT");
    return { numero: proximo };
  } catch (erro) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}
