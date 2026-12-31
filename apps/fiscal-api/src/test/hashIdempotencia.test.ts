/**
 * Etapa 5.10, Bloco B (RELATORIO_DIAGNOSTICO_ETAPA_5_9.md, Bloco D):
 * comportamento de calcularPayloadHash() via emitirDocumentoSimulado - os 7
 * cenarios pedidos, mais a confirmacao de que cenarioSimulado fica fora do
 * hash (decisao documentada em emissao.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { ConflitoIdempotenciaError } from "../servicos/tiposApi.js";
import { montarContextoTeste, montarSolicitacao, itemFicticio } from "../testSupport/apoio.js";

function itemB() {
  return {
    cProd: "0002-B",
    xProd: "PRODUTO B DE TESTE",
    NCM: "61091000",
    CFOP: "5102",
    uCom: "UN",
    qCom: 1,
    vUnCom: 5,
    vProd: 5,
    origem: "0" as const,
    cst: "00",
    pIcms: 18,
  };
}

test("Hash - 1: mesma chave, mesmos itens, mesma ordem -> idempotente, mesmo documento", async () => {
  const ctx = await montarContextoTeste();
  const chave = "hash-1";
  const itens = [itemFicticio(), itemB()];

  const a = await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens }));
  const b = await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens }));

  assert.equal(b.documentoId, a.documentoId);
  assert.equal(b.reutilizadoPorIdempotencia, true);
  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais");
  assert.equal(documentos.rows.length, 1);
});

test("Hash - 2: mesma chave, mesmos itens, ORDEM DIFERENTE -> idempotente (hash canonico), nunca conflito", async () => {
  const ctx = await montarContextoTeste();
  const chave = "hash-2";

  const a = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens: [itemFicticio(), itemB()] }),
  );
  const b = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens: [itemB(), itemFicticio()] }),
  );

  assert.equal(b.documentoId, a.documentoId, "itens reordenados devem ser tratados como o MESMO conteudo fiscal");
  assert.equal(b.reutilizadoPorIdempotencia, true);
  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais");
  assert.equal(documentos.rows.length, 1);

  // A ordem ORIGINAL (da primeira chamada, que venceu) e a persistida no XML -
  // confirma que a canonizacao do hash nunca alterou a ordem usada no documento.
  const doc = await ctx.db.query<{ xml: string }>("SELECT xml FROM documentos_fiscais WHERE id = $1", [a.documentoId]);
  const posicaoA = doc.rows[0].xml.indexOf(itemFicticio().cProd);
  const posicaoB = doc.rows[0].xml.indexOf(itemB().cProd);
  assert.ok(posicaoA < posicaoB, "XML persistido deve refletir a ordem original da chamada vencedora (itemFicticio antes de itemB)");
});

test("Hash - 3: mesma chave, itens DIFERENTES -> conflito de idempotencia", async () => {
  const ctx = await montarContextoTeste();
  const chave = "hash-3";
  await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens: [itemFicticio()] }));

  await assert.rejects(
    () => emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens: [itemB()] })),
    ConflitoIdempotenciaError,
  );
});

test("Hash - 4: mesma chave, QUANTIDADE diferente no mesmo item -> conflito de idempotencia", async () => {
  const ctx = await montarContextoTeste();
  const chave = "hash-4";
  await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens: [itemFicticio()] }));

  const itemQuantidadeDiferente = { ...itemFicticio(), qCom: itemFicticio().qCom + 1 };
  await assert.rejects(
    () =>
      emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens: [itemQuantidadeDiferente] })),
    ConflitoIdempotenciaError,
  );
});

test("Hash - 5: mesma chave, VALOR diferente no mesmo item -> conflito de idempotencia", async () => {
  const ctx = await montarContextoTeste();
  const chave = "hash-5";
  await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens: [itemFicticio()] }));

  const itemValorDiferente = { ...itemFicticio(), vUnCom: itemFicticio().vUnCom + 1, vProd: itemFicticio().vProd + 1 };
  await assert.rejects(
    () =>
      emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, itens: [itemValorDiferente] })),
    ConflitoIdempotenciaError,
  );
});

test("Hash - 6: mesma chave, EMITENTE diferente -> conflito de idempotencia", async () => {
  const ctx = await montarContextoTeste();
  const chave = "hash-6";
  await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave }));

  await assert.rejects(
    () =>
      emitirDocumentoSimulado(
        ctx.db,
        ctx.provider,
        montarSolicitacao(ctx, { identificadorIdempotencia: chave, emitente: { cnpj: "22222222000199", xNome: "OUTRA EMPRESA FICTICIA", ie: "0011111110011", crt: "3", endereco: { xLgr: "RUA DE TESTE", nro: "100", xBairro: "CENTRO", cMun: "3106200", xMun: "BELO HORIZONTE", uf: "MG", cep: "30130000" } } }),
      ),
    ConflitoIdempotenciaError,
  );
});

test("Hash - 7: mesma chave, SERIE diferente -> conflito de idempotencia", async () => {
  const ctx = await montarContextoTeste();
  const chave = "hash-7";
  await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave }));

  // seedFicticio so cria uma serie - usa um UUID valido mas de outra serie
  // (inexistente) so para provocar hash diferente; o conflito de idempotencia
  // e detectado ANTES de qualquer tentativa de usar essa serie para numerar.
  await assert.rejects(
    () =>
      emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx, { identificadorIdempotencia: chave, serieId: "11111111-1111-4111-8111-111111111111" })),
    ConflitoIdempotenciaError,
  );
});

test("Hash - cenarioSimulado fica FORA do hash: mesma chave, mesmo conteudo fiscal, cenario diferente -> idempotente, cenario da PRIMEIRA chamada prevalece", async () => {
  const ctx = await montarContextoTeste();
  const chave = "hash-cenario";

  const primeira = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { identificadorIdempotencia: chave, cenarioSimulado: "autorizacao" }),
  );
  assert.equal(primeira.status, "autorizado");

  // Mesma chave, MESMO conteudo fiscal, cenario DIFERENTE ("rejeicao_781") -
  // deve ser absorvida como idempotente (hash igual), nunca gerar um segundo
  // documento nem aplicar o novo cenario.
  const segunda = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { identificadorIdempotencia: chave, cenarioSimulado: "rejeicao_781" }),
  );

  assert.equal(segunda.documentoId, primeira.documentoId);
  assert.equal(segunda.status, "autorizado", "o cenario da PRIMEIRA chamada deve prevalecer - a segunda nunca reautoriza nem rejeita");
  assert.equal(segunda.reutilizadoPorIdempotencia, true);

  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais");
  assert.equal(documentos.rows.length, 1, "nenhum segundo documento deve ser criado so por causa do cenario diferente");
});
