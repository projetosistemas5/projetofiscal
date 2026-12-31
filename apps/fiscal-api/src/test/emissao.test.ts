import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { ConflitoIdempotenciaError } from "../servicos/tiposApi.js";
import { montarContextoTeste, montarSolicitacao } from "../testSupport/apoio.js";

test("Cenario A - autorizacao: emissao feliz resulta em documento autorizado com protocolo", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx);

  const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  assert.equal(resultado.status, "autorizado");
  assert.ok(resultado.protocolo?.startsWith("SIMULADO-"), "protocolo deve ser claramente ficticio");
  assert.equal(resultado.chaveAcesso?.length, 44);
  assert.equal(resultado.reutilizadoPorIdempotencia, false);
});

test("Cenario B - rejeicao com codigo real 781 (Emissor nao habilitado)", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx, { cenarioSimulado: "rejeicao_781" });

  const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  assert.equal(resultado.status, "rejeitado");
  assert.equal(resultado.codigoRejeicao, "781");
  assert.match(resultado.motivoRejeicao ?? "", /nao habilitado/i);
});

test("Cenario B - rejeicao ficticia (codigo 9999, nunca apresentado como oficial)", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx, { cenarioSimulado: "rejeicao_ficticia_9999" });

  const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  assert.equal(resultado.status, "rejeitado");
  assert.equal(resultado.codigoRejeicao, "9999");
  assert.match(resultado.motivoRejeicao ?? "", /FICTICIA/);
});

test("Cenario C - timeout: erro de comunicacao temporario, e enfileirado para reprocessamento", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx, { cenarioSimulado: "timeout" });

  const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  assert.equal(resultado.status, "erro_comunicacao");
  assert.ok(resultado.motivoErroComunicacao);

  const fila = await ctx.db.query("SELECT * FROM fila_processamento WHERE status = 'pendente'");
  assert.equal(fila.rows.length, 1, "falha temporaria deve gerar item pendente na fila");
});

test("Cenario C - indisponivel: erro de comunicacao temporario, tambem enfileirado", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx, { cenarioSimulado: "indisponivel" });

  const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  assert.equal(resultado.status, "erro_comunicacao");
  const fila = await ctx.db.query("SELECT * FROM fila_processamento WHERE status = 'pendente'");
  assert.equal(fila.rows.length, 1);
});

test("Cenario C - resposta invalida: erro NAO temporario, mas com transmissao potencialmente realizada -> situacao_desconhecida, nao deve ser enfileirado", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx, { cenarioSimulado: "resposta_invalida" });

  const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  // "resposta_invalida" significa que uma resposta FOI recebida (so nao pode
  // ser interpretada com seguranca) - a transmissao certamente aconteceu, o
  // desfecho real e desconhecido. Por isso vira 'situacao_desconhecida', e
  // NUNCA 'rejeitado' nem um 'erro_comunicacao' generico (Etapa 5.6, M2).
  assert.equal(resultado.status, "situacao_desconhecida");
  const fila = await ctx.db.query("SELECT * FROM fila_processamento");
  assert.equal(fila.rows.length, 0, "erro nao-temporario nao deve gerar reprocessamento");
});

test("Cenario D - idempotencia: repetir a mesma solicitacao retorna o mesmo documento, sem reprocessar", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx);

  const primeira = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
  const segunda = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

  assert.equal(segunda.documentoId, primeira.documentoId);
  assert.equal(segunda.chaveAcesso, primeira.chaveAcesso);
  assert.equal(segunda.reutilizadoPorIdempotencia, true);

  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais");
  assert.equal(documentos.rows.length, 1, "nao deve criar um segundo documento para a mesma idempotencia");
});

test("Cenario D (negativo) - mesma chave de idempotencia com payload DIFERENTE e rejeitada", async () => {
  const ctx = await montarContextoTeste();
  const chave = "pedido-fixo-conflito";
  const solicitacao1 = montarSolicitacao(ctx, { identificadorIdempotencia: chave });
  await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao1);

  const solicitacao2 = montarSolicitacao(ctx, {
    identificadorIdempotencia: chave,
    itens: [itemFicticioDiferente()],
  });

  await assert.rejects(
    () => emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao2),
    ConflitoIdempotenciaError,
  );
});

function itemFicticioDiferente() {
  return {
    cProd: "0002-DIFERENTE",
    xProd: "PRODUTO DIFERENTE",
    NCM: "61091000",
    CFOP: "5102",
    uCom: "UN",
    qCom: 99,
    vUnCom: 1,
    vProd: 99,
    origem: "0",
    cst: "00",
    pIcms: 18,
  };
}

test("Validacao - payload invalido (itens vazio) e rejeitado antes de tocar o provider", async () => {
  const ctx = await montarContextoTeste();
  const solicitacao = montarSolicitacao(ctx, { itens: [] });

  await assert.rejects(() => emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao));

  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais");
  assert.equal(documentos.rows.length, 0, "nenhum documento deve ser criado para payload invalido");
});
