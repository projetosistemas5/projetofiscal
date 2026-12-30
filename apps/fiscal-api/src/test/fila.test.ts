import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { processarUmItemDaFila } from "../servicos/fila.js";
import { consultarSituacaoPorChave } from "../servicos/consulta.js";
import { montarContextoTeste, montarSolicitacao } from "../testSupport/apoio.js";

test("Fila - processar sem itens pendentes retorna 'vazio'", async () => {
  const ctx = await montarContextoTeste();

  const resultado = await processarUmItemDaFila(ctx.db, ctx.provider);

  assert.equal(resultado, "vazio");
});

test("Fila - reprocessamento de falha temporaria (timeout) conclui com autorizacao", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { cenarioSimulado: "timeout" }),
  );
  assert.equal(emitido.status, "erro_comunicacao");

  const resultado = await processarUmItemDaFila(ctx.db, ctx.provider);
  assert.equal(resultado, "concluido");

  const situacao = await consultarSituacaoPorChave(ctx.db, emitido.chaveAcesso!);
  assert.equal(situacao.status, "autorizado", "retentativa sem cenario simulado deve autorizar por padrao");

  const fila = await ctx.db.query("SELECT * FROM fila_processamento WHERE id IS NOT NULL");
  const concluidas = fila.rows.filter((r: { status: string }) => r.status === "concluida");
  assert.equal(concluidas.length, 1);
});

test("Fila - item ja resolvido por outro caminho nao e reprocessado (marcado concluido direto)", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { cenarioSimulado: "timeout" }),
  );

  await ctx.db.query(`UPDATE documentos_fiscais SET status = 'cancelado' WHERE id = $1`, [
    emitido.documentoId,
  ]);

  const resultado = await processarUmItemDaFila(ctx.db, ctx.provider);
  assert.equal(resultado, "concluido");

  const situacao = await consultarSituacaoPorChave(ctx.db, emitido.chaveAcesso!);
  assert.equal(situacao.status, "cancelado", "documento ja resolvido nao deve ser sobrescrito pela fila");
});
