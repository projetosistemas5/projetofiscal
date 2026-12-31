/**
 * Etapa 5.8, achado P1 - idempotencia sob concorrencia REAL contra
 * PostgreSQL, apos a correcao (RELATORIO_ETAPA_5_8.md).
 *
 * Ate a Etapa 5.7, emitirDocumentoSimulado() fazia "verificar se ja existe" e
 * so DEPOIS "inserir" - nao atomico. A partir desta etapa, o registro da
 * solicitacao usa INSERT ... ON CONFLICT (...) DO NOTHING ... RETURNING id
 * (ver registrarOuRecuperarSolicitacao() em
 * apps/fiscal-api/src/servicos/emissao.ts): o proprio banco decide, de forma
 * atomica, quem "venceu" o direito de criar a solicitacao - quem perde nunca
 * recebe um erro bruto do driver, so um resultado tratado (documento
 * reaproveitado, ou um ConflitoIdempotenciaError limpo se o conteudo
 * divergir).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { PgLike } from "@motor-fiscal/database";
import type { FiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { processarUmItemDaFila } from "../servicos/fila.js";
import { ConflitoIdempotenciaError, type ResultadoEmissao } from "../servicos/tiposApi.js";
import { montarSolicitacao } from "../testSupport/apoio.js";
import { montarContextoPgReal, encerrarContextoPgReal } from "./apoioPg.js";

async function dispararConcorrentes(
  db: PgLike,
  provider: FiscalAuthorizationProvider,
  solicitacao: unknown,
  quantidade: number,
): Promise<PromiseSettledResult<ResultadoEmissao>[]> {
  return Promise.allSettled(
    Array.from({ length: quantidade }, () => emitirDocumentoSimulado(db, provider, solicitacao)),
  );
}

function resumirResultados(resultados: PromiseSettledResult<ResultadoEmissao>[]) {
  const cumpridas = resultados.filter(
    (r): r is PromiseFulfilledResult<ResultadoEmissao> => r.status === "fulfilled",
  );
  const rejeitadas = resultados.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  return { cumpridas, rejeitadas };
}

for (const quantidade of [2, 10, 50, 100]) {
  test(`P1 - ${quantidade} requisicoes simultaneas com MESMA chave e MESMO conteudo: 1 solicitacao, 1 documento, todas recebem o mesmo documento logico`, async () => {
    const ctx = await montarContextoPgReal();
    try {
      const chave = `p1-mesma-chave-${quantidade}`;
      const solicitacao = montarSolicitacao(ctx, { identificadorIdempotencia: chave });

      // Etapa 5.10, Bloco D: documenta as conexoes fisicas REAIS do pool (ver
      // packages/database/src/postgresReal/conexaoTeste.ts - `new Pool({...})`
      // sem `max` configurado, portanto limite padrao de 10) durante a propria
      // rajada de chamadas - nunca apresenta "quantidade" chamadas submetidas
      // como se fossem "quantidade" conexoes fisicas simultaneas quando o pool
      // nao permite isso (RELATORIO_DIAGNOSTICO_ETAPA_5_9.md, Bloco E).
      const pool = ctx.db as unknown as { totalCount: number; idleCount: number; waitingCount: number };
      const disparo = dispararConcorrentes(ctx.db, ctx.provider, solicitacao, quantidade);
      await new Promise<void>((r) => setTimeout(r, 5));
      console.log(
        `[P1 - informativo, ${quantidade}x] pool no auge da rajada: totalCount=${pool.totalCount} ` +
          `idleCount=${pool.idleCount} waitingCount=${pool.waitingCount} (max configurado=10, default do pg.Pool)`,
      );
      const resultados = await disparo;
      const { cumpridas, rejeitadas } = resumirResultados(resultados);

      if (rejeitadas.length > 0) {
        console.log(
          `[P1 - informativo, ${quantidade}x] ${rejeitadas.length} chamada(s) rejeitada(s) inesperadamente: ` +
            rejeitadas.map((r) => r.reason?.message ?? r.reason).join(" | "),
        );
      }
      assert.equal(
        rejeitadas.length,
        0,
        "com mesma chave e mesmo conteudo, NENHUMA chamada concorrente deve ser rejeitada (nunca erro bruto de constraint)",
      );
      assert.equal(cumpridas.length, quantidade, "todas as chamadas devem se resolver com sucesso");

      // Conferencia direta no banco (nao so o retorno da funcao).
      const solicitacoes = await ctx.db.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM solicitacoes_emissao WHERE identificador_idempotencia = $1`,
        [chave],
      );
      assert.equal(solicitacoes.rows[0].total, "1", "exatamente 1 solicitacao persistida");

      const documentos = await ctx.db.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM documentos_fiscais d
         JOIN solicitacoes_emissao s ON s.id = d.solicitacao_id
         WHERE s.identificador_idempotencia = $1`,
        [chave],
      );
      assert.equal(documentos.rows[0].total, "1", "exatamente 1 documento fiscal persistido");

      // Todas as N chamadas devem ter recebido o MESMO documento logico -
      // mesmo documentoId, mesma chaveAcesso, mesma numeracao, mesmo estado final.
      const documentoIds = new Set(cumpridas.map((r) => r.value.documentoId));
      const chavesAcesso = new Set(cumpridas.map((r) => r.value.chaveAcesso));
      const statusFinais = new Set(cumpridas.map((r) => r.value.status));
      assert.equal(documentoIds.size, 1, `todas as ${quantidade} chamadas devem apontar para o MESMO documentoId`);
      assert.equal(chavesAcesso.size, 1, "todas devem apontar para a MESMA chave de acesso (mesma numeracao)");
      assert.equal(statusFinais.size, 1, "todas devem reportar o MESMO estado final");
      assert.equal([...statusFinais][0], "autorizado");

      // Confirma tambem que a numeracao nao duplicou: so 1 numero foi consumido.
      const numeracao = await ctx.db.query<{ total: string }>(
        `SELECT count(DISTINCT numero)::text AS total FROM documentos_fiscais d
         JOIN solicitacoes_emissao s ON s.id = d.solicitacao_id
         WHERE s.identificador_idempotencia = $1`,
        [chave],
      );
      assert.equal(numeracao.rows[0].total, "1", "nenhuma duplicidade de numeracao provocada pela corrida");
    } finally {
      await encerrarContextoPgReal(ctx);
    }
  });
}

test("P1 - duas requisicoes simultaneas com MESMA chave e conteudo DIFERENTE: uma sucede, a outra recebe ConflitoIdempotenciaError (nunca erro bruto), documento original preservado", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const chave = "p1-conteudo-diferente-1";
    const solicitacaoA = montarSolicitacao(ctx, { identificadorIdempotencia: chave });
    const solicitacaoB = montarSolicitacao(ctx, {
      identificadorIdempotencia: chave,
      itens: [{ ...solicitacaoA.itens[0], qCom: 999 }],
    });

    const resultados = await Promise.allSettled([
      emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacaoA),
      emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacaoB),
    ]);
    const { cumpridas, rejeitadas } = resumirResultados(resultados);

    assert.equal(cumpridas.length, 1, "exatamente uma das duas deve suceder (a que venceu a corrida)");
    assert.equal(rejeitadas.length, 1, "exatamente uma das duas deve ser rejeitada");
    assert.ok(
      rejeitadas[0].reason instanceof ConflitoIdempotenciaError,
      `a rejeicao deve ser um ConflitoIdempotenciaError claro, nunca um erro bruto de constraint - recebido: ${rejeitadas[0].reason?.constructor?.name}: ${rejeitadas[0].reason?.message}`,
    );

    const solicitacoes = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM solicitacoes_emissao WHERE identificador_idempotencia = $1`,
      [chave],
    );
    assert.equal(solicitacoes.rows[0].total, "1", "nenhum novo documento/solicitacao criado pela chamada rejeitada");

    const documentos = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM documentos_fiscais d
       JOIN solicitacoes_emissao s ON s.id = d.solicitacao_id
       WHERE s.identificador_idempotencia = $1`,
      [chave],
    );
    assert.equal(documentos.rows[0].total, "1", "o documento original permanece unico e integro");

    // O documento persistido corresponde ao conteudo da chamada VENCEDORA
    // (qualquer uma das duas, dependendo do timing), nunca uma mistura/sobrescrita.
    const vencedora = cumpridas[0].value;
    const persistido = await ctx.db.query<{ numero: string }>(
      `SELECT numero FROM documentos_fiscais WHERE id = $1`,
      [vencedora.documentoId],
    );
    assert.equal(persistido.rows.length, 1);
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("P1 - requisicoes concorrentes com chaves de idempotencia DIFERENTES nunca interferem entre si", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacaoX = montarSolicitacao(ctx, { identificadorIdempotencia: "p1-chave-x" });
    const solicitacaoY = montarSolicitacao(ctx, { identificadorIdempotencia: "p1-chave-y" });

    const [resultadoX, resultadoY] = await Promise.all([
      emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacaoX),
      emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacaoY),
    ]);

    assert.notEqual(resultadoX.documentoId, resultadoY.documentoId);
    assert.notEqual(resultadoX.chaveAcesso, resultadoY.chaveAcesso);

    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM solicitacoes_emissao WHERE identificador_idempotencia IN ('p1-chave-x', 'p1-chave-y')`,
    );
    assert.equal(total.rows[0].total, "2");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("P1 - repetir a mesma solicitacao apos documento AUTORIZADO retorna o mesmo documento, sem nova solicitacao/documento", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = montarSolicitacao(ctx, { identificadorIdempotencia: "p1-repeticao-autorizado" });
    const primeira = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(primeira.status, "autorizado");

    const segunda = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(segunda.documentoId, primeira.documentoId);
    assert.equal(segunda.chaveAcesso, primeira.chaveAcesso);
    assert.equal(segunda.status, "autorizado");
    assert.equal(segunda.reutilizadoPorIdempotencia, true);

    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM documentos_fiscais d
       JOIN solicitacoes_emissao s ON s.id = d.solicitacao_id
       WHERE s.identificador_idempotencia = 'p1-repeticao-autorizado'`,
    );
    assert.equal(total.rows[0].total, "1");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("P1 - repetir a mesma solicitacao apos documento REJEITADO retorna o mesmo documento rejeitado, sem nova tentativa", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = montarSolicitacao(ctx, {
      identificadorIdempotencia: "p1-repeticao-rejeitado",
      cenarioSimulado: "rejeicao_781",
    });
    const primeira = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(primeira.status, "rejeitado");

    const segunda = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(segunda.documentoId, primeira.documentoId);
    assert.equal(segunda.status, "rejeitado");
    assert.equal(segunda.codigoRejeicao, "781");
    assert.equal(segunda.reutilizadoPorIdempotencia, true);

    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM documentos_fiscais d
       JOIN solicitacoes_emissao s ON s.id = d.solicitacao_id
       WHERE s.identificador_idempotencia = 'p1-repeticao-rejeitado'`,
    );
    assert.equal(total.rows[0].total, "1");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("P1 - repetir a mesma solicitacao apos situacao_desconhecida retorna o mesmo documento, sem nova tentativa de autorizacao", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = montarSolicitacao(ctx, {
      identificadorIdempotencia: "p1-repeticao-situacao-desconhecida",
      cenarioSimulado: "timeout",
    });
    const primeira = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(primeira.status, "erro_comunicacao");

    for (let i = 0; i < 3; i++) {
      await processarUmItemDaFila(ctx.db, ctx.provider);
    }
    const docAposEsgotamento = await ctx.db.query<{ status: string }>(
      `SELECT status FROM documentos_fiscais WHERE id = $1`,
      [primeira.documentoId],
    );
    assert.equal(docAposEsgotamento.rows[0].status, "situacao_desconhecida");

    const segunda = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(segunda.documentoId, primeira.documentoId);
    assert.equal(segunda.status, "situacao_desconhecida");
    assert.equal(segunda.reutilizadoPorIdempotencia, true);

    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM documentos_fiscais d
       JOIN solicitacoes_emissao s ON s.id = d.solicitacao_id
       WHERE s.identificador_idempotencia = 'p1-repeticao-situacao-desconhecida'`,
    );
    assert.equal(total.rows[0].total, "1");

    // Confirma tambem que nenhuma nova tarefa de fila 'pendente' foi criada
    // pela segunda chamada (nao ha reenfileiramento a partir de uma repeticao
    // de solicitacao ja resolvida).
    const filaPendente = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM fila_processamento
       WHERE payload->>'documentoId' = $1 AND status = 'pendente'`,
      [primeira.documentoId],
    );
    assert.equal(filaPendente.rows[0].total, "0");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
