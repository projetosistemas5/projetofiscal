/**
 * Etapa 5.7, item G - dois "workers" (duas chamadas concorrentes de
 * processarUmItemDaFila, cada uma com sua propria conexao do pool) disputando
 * a MESMA fila contra PostgreSQL REAL.
 *
 * Este e o teste que prova (ou desmente) o FOR UPDATE de
 * apps/fiscal-api/src/servicos/fila.ts de verdade: contra pg-mem o SELECT ...
 * FOR UPDATE nao bloqueia nada (ver cenario G em apps/fiscal-api/src/test/fila.test.ts
 * - na verdade esse arquivo so testa chamadas sequenciais), entao nunca
 * poderia provar isto. Aqui, as duas chamadas comecam via Promise.all, sem
 * nenhum await sequencial entre elas.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { processarUmItemDaFila } from "../servicos/fila.js";
import { montarSolicitacao } from "../testSupport/apoio.js";
import { montarContextoPgReal, encerrarContextoPgReal } from "./apoioPg.js";

test("G - dois workers concorrentes disputando o MESMO item pendente: so um processa, o outro recebe 'vazio' (nunca os dois autorizam o mesmo documento)", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = montarSolicitacao(ctx, {
      identificadorIdempotencia: "worker-concorrente-1",
      cenarioSimulado: "timeout",
    });
    const emissao = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(emissao.status, "erro_comunicacao");
    await ctx.db.query(`UPDATE documentos_fiscais SET cenario_simulado = 'autorizacao' WHERE id = $1`, [
      emissao.documentoId,
    ]);

    // As duas chamadas comecam ao mesmo tempo - nenhum await entre elas.
    const [resultadoWorkerA, resultadoWorkerB] = await Promise.all([
      processarUmItemDaFila(ctx.db, ctx.provider),
      processarUmItemDaFila(ctx.db, ctx.provider),
    ]);

    const resultados = [resultadoWorkerA, resultadoWorkerB].sort();
    assert.deepEqual(
      resultados,
      ["concluido", "vazio"],
      `exatamente um worker deveria processar o item e o outro encontrar a fila vazia - obtido: ${resultados.join(", ")}`,
    );

    // Confirma que o documento foi autorizado uma unica vez - nunca duas
    // chamadas de protocolo/autorizacao para o mesmo documento.
    const doc = await ctx.db.query<{ status: string }>(`SELECT status FROM documentos_fiscais WHERE id = $1`, [
      emissao.documentoId,
    ]);
    assert.equal(doc.rows[0].status, "autorizado");

    const filaFinal = await ctx.db.query<{ status: string }>(
      `SELECT status FROM fila_processamento WHERE payload->>'documentoId' = $1`,
      [emissao.documentoId],
    );
    assert.equal(filaFinal.rows[0].status, "concluida");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("G - dois workers concorrentes com a fila vazia: ambos recebem 'vazio', nenhum erro", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const [a, b] = await Promise.all([
      processarUmItemDaFila(ctx.db, ctx.provider),
      processarUmItemDaFila(ctx.db, ctx.provider),
    ]);
    assert.deepEqual([a, b], ["vazio", "vazio"]);
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("G - tres workers concorrentes disputando DOIS itens pendentes: cada item e processado exatamente uma vez no total", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const sol1 = montarSolicitacao(ctx, { identificadorIdempotencia: "worker-multi-1", cenarioSimulado: "timeout" });
    const sol2 = montarSolicitacao(ctx, { identificadorIdempotencia: "worker-multi-2", cenarioSimulado: "timeout" });
    const e1 = await emitirDocumentoSimulado(ctx.db, ctx.provider, sol1);
    const e2 = await emitirDocumentoSimulado(ctx.db, ctx.provider, sol2);
    await ctx.db.query(`UPDATE documentos_fiscais SET cenario_simulado = 'autorizacao' WHERE id = ANY($1::uuid[])`, [
      [e1.documentoId, e2.documentoId],
    ]);

    const resultados = await Promise.all([
      processarUmItemDaFila(ctx.db, ctx.provider),
      processarUmItemDaFila(ctx.db, ctx.provider),
      processarUmItemDaFila(ctx.db, ctx.provider),
    ]);

    const concluidos = resultados.filter((r) => r === "concluido").length;
    const vazios = resultados.filter((r) => r === "vazio").length;
    assert.equal(concluidos, 2, "exatamente os 2 itens pendentes devem ser concluidos no total, nunca mais");
    assert.equal(vazios, 1, "o worker excedente (3 workers para 2 itens) deve encontrar a fila vazia");

    const docs = await ctx.db.query<{ status: string }>(
      `SELECT status FROM documentos_fiscais WHERE id = ANY($1::uuid[])`,
      [[e1.documentoId, e2.documentoId]],
    );
    assert.ok(docs.rows.every((d) => d.status === "autorizado"), "ambos os documentos devem estar autorizados, cada um exatamente uma vez");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
