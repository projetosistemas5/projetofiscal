/**
 * Etapa 5.7, item B - numeracao fiscal concorrente, contra PostgreSQL REAL.
 *
 * Este e o teste que o pg-mem NUNCA poderia provar de verdade (ver
 * apps/fiscal-api/src/servicos/numeracao.ts e
 * docs/ETAPA_5_5_SIMULACAO_FISCAL.md secao 3.1): pg-mem e single-threaded e
 * nao bloqueia linhas - aqui, 50 conexoes/transacoes REALMENTE concorrentes
 * (Promise.all, sem await sequencial) disputam o mesmo FOR UPDATE contra um
 * motor Postgres de verdade.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { obterProximoNumeroAtomico } from "../servicos/numeracao.js";
import { montarContextoPgReal, encerrarContextoPgReal } from "./apoioPg.js";

const TOTAL_CHAMADAS_CONCORRENTES = 50;

test("B - 50 solicitacoes de numeracao REALMENTE concorrentes nunca duplicam nem pulam numeros", async () => {
  const ctx = await montarContextoPgReal();
  try {
    // Promise.all, nao um loop com await: todas as 50 chamadas comecam antes
    // de qualquer uma terminar - cada obterProximoNumeroAtomico abre sua
    // propria conexao (db.connect()) e sua propria transacao com FOR UPDATE.
    const resultados = await Promise.all(
      Array.from({ length: TOTAL_CHAMADAS_CONCORRENTES }, () =>
        obterProximoNumeroAtomico(ctx.db, ctx.seed.serieId, "simulacao"),
      ),
    );

    const numeros = resultados.map((r) => r.numero).sort((a, b) => a - b);
    const numerosUnicos = new Set(numeros);

    assert.equal(numeros.length, TOTAL_CHAMADAS_CONCORRENTES, "todas as 50 chamadas devem retornar um numero");
    assert.equal(
      numerosUnicos.size,
      TOTAL_CHAMADAS_CONCORRENTES,
      `nenhum numero pode se repetir sob concorrencia real - gerados: ${numeros.join(",")}`,
    );
    assert.deepEqual(
      numeros,
      Array.from({ length: TOTAL_CHAMADAS_CONCORRENTES }, (_, i) => i + 1),
      "a sequencia final deve ser exatamente 1..50, sem lacunas (atomicidade das 50 transacoes)",
    );

    const persistido = await ctx.db.query<{ ultimo_numero: string }>(
      `SELECT ultimo_numero FROM numeracao_controle WHERE serie_id = $1 AND ambiente = 'simulacao'`,
      [ctx.seed.serieId],
    );
    assert.equal(
      Number(persistido.rows[0].ultimo_numero),
      TOTAL_CHAMADAS_CONCORRENTES,
      "o valor final persistido deve refletir exatamente as 50 operacoes, nao mais nem menos",
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("B - duas series diferentes numeram de forma independente sob concorrencia (sem interferencia cruzada)", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const serieB = await ctx.db.query<{ id: string }>(
      `INSERT INTO series (estabelecimento_id, modelo, serie) VALUES ($1, '65', 2) RETURNING id`,
      [ctx.seed.estabelecimentoId],
    );
    await ctx.db.query(`INSERT INTO numeracao_controle (serie_id, ambiente) VALUES ($1, 'simulacao')`, [
      serieB.rows[0].id,
    ]);

    const [resultadosA, resultadosB] = await Promise.all([
      Promise.all(
        Array.from({ length: 20 }, () => obterProximoNumeroAtomico(ctx.db, ctx.seed.serieId, "simulacao")),
      ),
      Promise.all(Array.from({ length: 20 }, () => obterProximoNumeroAtomico(ctx.db, serieB.rows[0].id, "simulacao"))),
    ]);

    const numerosA = new Set(resultadosA.map((r) => r.numero));
    const numerosB = new Set(resultadosB.map((r) => r.numero));
    assert.equal(numerosA.size, 20);
    assert.equal(numerosB.size, 20);
    assert.deepEqual([...numerosA].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
    assert.deepEqual([...numerosB].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
