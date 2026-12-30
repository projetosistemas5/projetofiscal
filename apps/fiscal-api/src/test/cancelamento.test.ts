import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import {
  cancelarDocumentoSimulado,
  DocumentoNaoAutorizadoError,
} from "../servicos/cancelamento.js";
import { MockFiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { montarContextoTeste, montarSolicitacao } from "../testSupport/apoio.js";

const JUSTIFICATIVA_VALIDA = "Cancelamento de teste automatizado, motivo ficticio.";

test("Cenario F - cancelamento: documento autorizado e cancelado com sucesso", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx));

  const resultado = await cancelarDocumentoSimulado(ctx.db, ctx.provider, emitido.chaveAcesso!, {
    justificativa: JUSTIFICATIVA_VALIDA,
  });

  assert.equal(resultado.encontrado, true);
  assert.equal(resultado.status, "cancelado");
  assert.ok(resultado.protocoloCancelamento?.startsWith("SIMULADO-"));

  const eventos = await ctx.db.query("SELECT * FROM eventos_fiscais WHERE tipo_evento = 'cancelamento'");
  assert.equal(eventos.rows.length, 1, "deve registrar um evento de cancelamento");
});

test("Cenario F - cancelamento: chave de acesso inexistente retorna encontrado=false", async () => {
  const ctx = await montarContextoTeste();

  const resultado = await cancelarDocumentoSimulado(ctx.db, ctx.provider, "0".repeat(44), {
    justificativa: JUSTIFICATIVA_VALIDA,
  });

  assert.equal(resultado.encontrado, false);
});

test("Cenario F - cancelamento: documento rejeitado nao pode ser cancelado", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { cenarioSimulado: "rejeicao_781" }),
  );

  await assert.rejects(
    () =>
      cancelarDocumentoSimulado(ctx.db, ctx.provider, emitido.chaveAcesso!, {
        justificativa: JUSTIFICATIVA_VALIDA,
      }),
    DocumentoNaoAutorizadoError,
  );
});

test("Cenario F - cancelamento: documento ja cancelado nao pode ser cancelado de novo", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx));
  await cancelarDocumentoSimulado(ctx.db, ctx.provider, emitido.chaveAcesso!, {
    justificativa: JUSTIFICATIVA_VALIDA,
  });

  await assert.rejects(
    () =>
      cancelarDocumentoSimulado(ctx.db, ctx.provider, emitido.chaveAcesso!, {
        justificativa: JUSTIFICATIVA_VALIDA,
      }),
    DocumentoNaoAutorizadoError,
  );
});

test("Cenario F - cancelamento: erro de comunicacao (timeout) nao altera o status do documento", async () => {
  const ctx = await montarContextoTeste();
  const emitido = await emitirDocumentoSimulado(ctx.db, ctx.provider, montarSolicitacao(ctx));

  const resultado = await cancelarDocumentoSimulado(ctx.db, ctx.provider, emitido.chaveAcesso!, {
    justificativa: JUSTIFICATIVA_VALIDA,
    cenarioSimulado: "timeout",
  });

  assert.equal(resultado.encontrado, true);
  assert.equal(resultado.status, "autorizado", "status original deve ser preservado apos falha de comunicacao");
  assert.ok(resultado.motivoErroComunicacao);
});

test("Provider direto - cancelamento com protocolo divergente e rejeitado (codigo ficticio 9998)", async () => {
  const provider = new MockFiscalAuthorizationProvider();
  const chaveAcesso = "1".repeat(44);
  await provider.autorizar({ chaveAcesso, xmlAssinado: "<xml/>", ambiente: "simulacao" });

  const resultado = await provider.cancelar({
    chaveAcesso,
    protocoloAutorizacao: "SIMULADO-PROTOCOLO-ERRADO",
    justificativa: JUSTIFICATIVA_VALIDA,
  });

  assert.equal(resultado.tipo, "rejeitado");
  if (resultado.tipo === "rejeitado") {
    assert.equal(resultado.codigo, "9998");
    assert.match(resultado.motivo, /FICTICIO/);
  }
});

test("Provider direto - cancelamento de documento nunca autorizado (codigo ficticio 9998)", async () => {
  const provider = new MockFiscalAuthorizationProvider();

  const resultado = await provider.cancelar({
    chaveAcesso: "2".repeat(44),
    protocoloAutorizacao: "SIMULADO-QUALQUER",
    justificativa: JUSTIFICATIVA_VALIDA,
  });

  assert.equal(resultado.tipo, "rejeitado");
  if (resultado.tipo === "rejeitado") {
    assert.equal(resultado.codigo, "9998");
  }
});
