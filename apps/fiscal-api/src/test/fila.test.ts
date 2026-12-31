/**
 * Testes de mecanica basica da fila. O comportamento de persistencia do
 * cenario simulado entre retentativas e o esgotamento de tentativas
 * (Etapa 5.6, achado M2) tem testes dedicados em situacaoDesconhecida.test.ts.
 * A guarda defensiva contra reprocessar um documento ja em
 * 'situacao_desconhecida' (Etapa 5.8, achado M5) esta no final deste arquivo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { FiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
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

test("Fila - M5: documento em 'situacao_desconhecida' com tarefa 'pendente' inconsistente no banco NUNCA e reautorizado", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx));
  assert.equal(emitido.status, "autorizado");

  // Forca o documento para 'situacao_desconhecida' (equivalente ao desfecho
  // de um esgotamento de retentativas - ver situacaoDesconhecida.test.ts) e
  // cria, de proposito, uma tarefa de fila 'pendente' INCONSISTENTE apontando
  // para ele. Esse estado nao deveria surgir pelo fluxo normal (toda
  // transicao para 'situacao_desconhecida' ja move a fila para
  // 'falha_terminal' na mesma operacao - ver fila.ts) - o teste nao confia
  // nisso, e prova a guarda mesmo no pior caso.
  await ctx.db.query(`UPDATE documentos_fiscais SET status = 'situacao_desconhecida' WHERE id = $1`, [
    emitido.documentoId,
  ]);
  await ctx.db.query(`INSERT INTO fila_processamento (payload, status) VALUES ($1::jsonb, 'pendente')`, [
    JSON.stringify({
      tipo: "reprocessar_autorizacao",
      documentoId: emitido.documentoId,
      chaveAcesso: emitido.chaveAcesso,
    }),
  ]);

  // Provider que lanca se autorizar() for chamado - prova, nao so infere, que
  // a guarda intercepta ANTES de qualquer nova tentativa de autorizacao.
  const providerQueLancaSeChamado: FiscalAuthorizationProvider = {
    autorizar: async () => {
      throw new Error("NUNCA deveria ser chamado: o documento ja esta em 'situacao_desconhecida'.");
    },
    consultarSituacao: (input) => ctx.provider.consultarSituacao(input),
    cancelar: (input) => ctx.provider.cancelar(input),
  };

  const resultado = await processarUmItemDaFila(ctx.db, providerQueLancaSeChamado);
  assert.equal(resultado, "concluido", "a tarefa inconsistente deve ser marcada concluida, sem reautorizar");

  const situacao = await consultarSituacaoPorChave(ctx.db, emitido.chaveAcesso!);
  assert.equal(situacao.status, "situacao_desconhecida", "o status nunca deve mudar/voltar a ser autorizado");

  const filaFinal = await ctx.db.query<{ status: string }>(
    `SELECT status FROM fila_processamento WHERE payload->>'documentoId' = $1`,
    [emitido.documentoId],
  );
  assert.equal(filaFinal.rows[0].status, "concluida");
});
