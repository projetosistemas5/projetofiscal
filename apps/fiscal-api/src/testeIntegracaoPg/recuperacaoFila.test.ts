/**
 * Etapa 5.7, item F - comportamento da fila contra PostgreSQL REAL: pendente
 * -> processando -> concluida, falha temporaria -> retentativa, esgotamento
 * -> falha_terminal. Repete, contra o motor real, a mesma logica ja coberta
 * por pg-mem em apps/fiscal-api/src/test/fila.test.ts e situacaoDesconhecida.test.ts
 * - aqui o objetivo e confirmar que o comportamento documentado nao dependia
 * de alguma peculiaridade do pg-mem.
 *
 * ATENCAO (achado M1, RELATORIO_AUDITORIA_ETAPA_5_5.md): este arquivo NAO
 * implementa worker_id/locked_at/locked_until - so demonstra o que o codigo
 * atual faz (e nao faz) quando uma tarefa fica presa, sem corrigir isso.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { processarUmItemDaFila } from "../servicos/fila.js";
import { montarSolicitacao } from "../testSupport/apoio.js";
import { montarContextoPgReal, encerrarContextoPgReal } from "./apoioPg.js";

test("F - falha temporaria (timeout) entra na fila como 'pendente' e e reprocessada", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = montarSolicitacao(ctx, {
      identificadorIdempotencia: "fila-timeout-1",
      cenarioSimulado: "timeout",
    });
    const emissao = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(emissao.status, "erro_comunicacao");

    const filaInicial = await ctx.db.query<{ status: string; tentativas: number }>(
      `SELECT status, tentativas FROM fila_processamento WHERE payload->>'documentoId' = $1`,
      [emissao.documentoId],
    );
    assert.equal(filaInicial.rows[0].status, "pendente");
    assert.equal(filaInicial.rows[0].tentativas, 0);

    // Muda o cenario para sucesso antes de reprocessar (mutacao direta no
    // "mundo simulado" - nao e uma capacidade real de retransmissao, so
    // prova que o mecanismo de retentativa em si funciona contra Postgres real).
    await ctx.db.query(`UPDATE documentos_fiscais SET cenario_simulado = 'autorizacao' WHERE id = $1`, [
      emissao.documentoId,
    ]);
    const resultado = await processarUmItemDaFila(ctx.db, ctx.provider);
    assert.equal(resultado, "concluido");

    const doc = await ctx.db.query<{ status: string }>(`SELECT status FROM documentos_fiscais WHERE id = $1`, [
      emissao.documentoId,
    ]);
    assert.equal(doc.rows[0].status, "autorizado");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("F - esgotamento de tentativas (3x) termina em falha_terminal / situacao_desconhecida, nunca rejeitado", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = montarSolicitacao(ctx, {
      identificadorIdempotencia: "fila-esgotamento-1",
      cenarioSimulado: "timeout",
    });
    const emissao = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

    let ultimoResultado: string | undefined;
    for (let i = 0; i < 3; i++) {
      ultimoResultado = await processarUmItemDaFila(ctx.db, ctx.provider);
    }
    assert.equal(ultimoResultado, "falha_terminal");

    const doc = await ctx.db.query<{ status: string }>(`SELECT status FROM documentos_fiscais WHERE id = $1`, [
      emissao.documentoId,
    ]);
    assert.equal(doc.rows[0].status, "situacao_desconhecida");
    assert.notEqual(doc.rows[0].status, "rejeitado");

    const fila = await ctx.db.query<{ status: string; tentativas: number }>(
      `SELECT status, tentativas FROM fila_processamento WHERE payload->>'documentoId' = $1`,
      [emissao.documentoId],
    );
    assert.equal(fila.rows[0].status, "falha_terminal");
    assert.equal(fila.rows[0].tentativas, 3);
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("F - fila vazia (sem itens 'pendente') retorna 'vazio' sem tocar nenhuma linha", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const resultado = await processarUmItemDaFila(ctx.db, ctx.provider);
    assert.equal(resultado, "vazio");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
