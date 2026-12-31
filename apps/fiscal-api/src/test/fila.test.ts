/**
 * Testes de mecanica basica da fila. O comportamento de persistencia do
 * cenario simulado entre retentativas e o esgotamento de tentativas
 * (Etapa 5.6, achado M2) tem testes dedicados em situacaoDesconhecida.test.ts.
 */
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
