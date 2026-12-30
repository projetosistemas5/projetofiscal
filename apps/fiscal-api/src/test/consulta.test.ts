import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { consultarSituacaoPorChave } from "../servicos/consulta.js";
import { montarContextoTeste, montarSolicitacao } from "../testSupport/apoio.js";

test("Cenario E - consulta: documento emitido e encontrado com status atual", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx);
  const emitido = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  const situacao = await consultarSituacaoPorChave(ctx.db, emitido.chaveAcesso!);

  assert.equal(situacao.encontrado, true);
  assert.equal(situacao.status, "autorizado");
  assert.equal(situacao.protocolo, emitido.protocolo);
});

test("Cenario E - consulta: chave de acesso inexistente retorna encontrado=false", async () => {
  const ctx = await montarContextoTeste();

  const situacao = await consultarSituacaoPorChave(ctx.db, "0".repeat(44));

  assert.equal(situacao.encontrado, false);
});
