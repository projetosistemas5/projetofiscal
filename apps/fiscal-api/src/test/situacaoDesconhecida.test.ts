/**
 * Testes do achado M2 (Etapa 5.6, pos-auditoria da Etapa 5.5): o status
 * 'situacao_desconhecida' so deve surgir quando uma falha de comunicacao
 * ocorre apos uma transmissao potencialmente realizada - nunca para uma
 * falha comprovadamente anterior ao envio, e nunca confundido com
 * 'rejeitado' (que exige uma rejeicao fiscal confirmada).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { processarUmItemDaFila } from "../servicos/fila.js";
import { consultarSituacaoPorChave } from "../servicos/consulta.js";
import { montarContextoTeste, montarSolicitacao } from "../testSupport/apoio.js";

test("M2 - timeout persistente esgota as 3 tentativas e termina em situacao_desconhecida (nunca rejeitado)", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { cenarioSimulado: "timeout" }),
  );
  assert.equal(emitido.status, "erro_comunicacao", "enquanto ha retentativa possivel, o status fica interino");

  // tentativas comeca em 0; cada timeout persistente soma 1. Com
  // MAX_TENTATIVAS=3, a 3a chamada (tentativas 0->1->2->3) e a que esgota.
  const r1 = await processarUmItemDaFila(ctx.db, ctx.provider);
  assert.equal(r1, "falha_temporaria");
  const r2 = await processarUmItemDaFila(ctx.db, ctx.provider);
  assert.equal(r2, "falha_temporaria");
  const r3 = await processarUmItemDaFila(ctx.db, ctx.provider);
  assert.equal(r3, "falha_terminal");

  const situacao = await consultarSituacaoPorChave(ctx.db, emitido.chaveAcesso!);
  assert.equal(situacao.status, "situacao_desconhecida");
  assert.notEqual(situacao.status, "rejeitado", "esgotar tentativas de comunicacao nunca vira rejeicao fiscal");

  const fila = await ctx.db.query("SELECT status FROM fila_processamento WHERE id IS NOT NULL");
  assert.equal(fila.rows[0].status, "falha_terminal");
});

test("M2 - falha comprovadamente anterior a transmissao (indisponivel) esgota as tentativas sem virar situacao_desconhecida", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { cenarioSimulado: "indisponivel" }),
  );
  assert.equal(emitido.status, "erro_comunicacao");

  await processarUmItemDaFila(ctx.db, ctx.provider);
  await processarUmItemDaFila(ctx.db, ctx.provider);
  const r3 = await processarUmItemDaFila(ctx.db, ctx.provider);
  assert.equal(r3, "falha_terminal");

  const situacao = await consultarSituacaoPorChave(ctx.db, emitido.chaveAcesso!);
  // "indisponivel" = o autorizador nunca foi alcancado - sabemos que nada
  // foi transmitido, entao NAO e uma situacao desconhecida.
  assert.equal(situacao.status, "erro_comunicacao");
});

test("M2 - recuperacao: se a condicao simulada mudar entre tentativas, o reprocessamento pode concluir com autorizacao", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { cenarioSimulado: "timeout" }),
  );

  const r1 = await processarUmItemDaFila(ctx.db, ctx.provider);
  assert.equal(r1, "falha_temporaria");

  // Simula a condicao de rede/SEFAZ se normalizando entre tentativas -
  // mutacao direta no "mundo simulado", nao uma capacidade do pg-mem.
  await ctx.db.query(`UPDATE documentos_fiscais SET cenario_simulado = 'autorizacao' WHERE id = $1`, [
    emitido.documentoId,
  ]);

  const r2 = await processarUmItemDaFila(ctx.db, ctx.provider);
  assert.equal(r2, "concluido");

  const situacao = await consultarSituacaoPorChave(ctx.db, emitido.chaveAcesso!);
  assert.equal(situacao.status, "autorizado");
});

test("M2 + idempotencia - reemitir com a mesma chave apos situacao_desconhecida retorna o mesmo documento, sem nova tentativa", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx, { cenarioSimulado: "timeout" });
  const emitido = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  await processarUmItemDaFila(ctx.db, ctx.provider);
  await processarUmItemDaFila(ctx.db, ctx.provider);
  await processarUmItemDaFila(ctx.db, ctx.provider);

  const situacaoAntes = await consultarSituacaoPorChave(ctx.db, emitido.chaveAcesso!);
  assert.equal(situacaoAntes.status, "situacao_desconhecida");

  // Mesma chave de idempotencia + mesmo payload: deve voltar o documento
  // existente, com seu status real (situacao_desconhecida) - nunca deve ser
  // tratado como "nunca emitido" nem gerar um segundo documento/transmissao.
  const reenvio = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  assert.equal(reenvio.reutilizadoPorIdempotencia, true);
  assert.equal(reenvio.documentoId, emitido.documentoId);
  assert.equal(reenvio.status, "situacao_desconhecida");

  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais");
  assert.equal(documentos.rows.length, 1, "nao pode criar um segundo documento para uma situacao desconhecida");
});
