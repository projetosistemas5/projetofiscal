/**
 * Etapa 5.10, Bloco C/D - recuperacaoOrfas.ts contra PostgreSQL REAL: o unico
 * lugar onde o protocolo de reivindicacao (SELECT ... FOR UPDATE, sem SKIP
 * LOCKED) pode ser testado sob concorrencia DE VERDADE (pg-mem e
 * single-threaded - ver src/test/recuperacaoOrfas.test.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { recuperarUmaSolicitacaoOrfa, MAX_TENTATIVAS_RECUPERACAO } from "../servicos/recuperacaoOrfas.js";
import { calcularPayloadHash } from "../servicos/emissao.js";
import { SolicitacaoEmissaoSchema } from "../servicos/tiposApi.js";
import { montarSolicitacao } from "../testSupport/apoio.js";
import { montarContextoPgReal, encerrarContextoPgReal } from "./apoioPg.js";

async function inserirSolicitacaoOrfa(
  ctx: Awaited<ReturnType<typeof montarContextoPgReal>>,
  chave: string,
  criadaHaMs = 60_000,
) {
  const input = montarSolicitacao(ctx, { identificadorIdempotencia: chave });
  const payloadHash = calcularPayloadHash(SolicitacaoEmissaoSchema.parse(input));
  const r = await ctx.db.query<{ id: string }>(
    `INSERT INTO solicitacoes_emissao
       (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload, criado_em)
     VALUES ($1, $2, $3, $4, $5::jsonb, now() - ($6 || ' milliseconds')::interval)
     RETURNING id`,
    [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, chave, payloadHash, JSON.stringify(input), String(criadaHaMs)],
  );
  return r.rows[0].id;
}

test("Orfa (PG real) - N workers disputando a MESMA unica orfa: exatamente um a retoma, os demais veem 'nenhuma_orfa_elegivel', nunca criam um segundo documento", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacaoId = await inserirSolicitacaoOrfa(ctx, "orfa-pg-disputa-1");

    const resultados = await Promise.all(
      Array.from({ length: 5 }, () => recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider)),
    );

    const retomadas = resultados.filter((r) => r.resultado === "retomada");
    const nenhuma = resultados.filter((r) => r.resultado === "nenhuma_orfa_elegivel");
    assert.equal(retomadas.length, 1, "exatamente UM worker deve retomar a unica orfa disponivel");
    assert.equal(nenhuma.length, 4, "os demais workers nao devem encontrar nenhuma orfa elegivel (ja reivindicada)");
    if (retomadas[0].resultado === "retomada") {
      assert.equal(retomadas[0].solicitacaoId, solicitacaoId);
    }

    const documentos = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM documentos_fiscais WHERE solicitacao_id = $1`,
      [solicitacaoId],
    );
    assert.equal(documentos.rows[0].total, "1", "nunca mais de um documento para a mesma solicitacao (M3), mesmo sob disputa real");

    const linha = await ctx.db.query<{ tentativas_recuperacao: number }>(
      `SELECT tentativas_recuperacao FROM solicitacoes_emissao WHERE id = $1`,
      [solicitacaoId],
    );
    assert.equal(linha.rows[0].tentativas_recuperacao, 1, "apenas UMA tentativa de recuperacao deve ter sido contabilizada, nao uma por worker");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("Orfa (PG real) - N workers, MULTIPLAS orfas elegiveis: cada orfa e retomada por exatamente um worker, nenhuma e pulada, nenhuma e duplicada", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const ids = await Promise.all(
      Array.from({ length: 4 }, (_, i) => inserirSolicitacaoOrfa(ctx, `orfa-pg-multi-${i}`, 60_000 + i * 100)),
    );

    // 8 workers para 4 orfas - metade deve ficar sem nada para retomar.
    const resultados = await Promise.all(
      Array.from({ length: 8 }, () => recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider)),
    );
    const retomadas = resultados.filter((r) => r.resultado === "retomada");
    assert.equal(retomadas.length, 4, "cada uma das 4 orfas deve ser retomada exatamente uma vez no total");

    const idsRetomados = retomadas.map((r) => (r.resultado === "retomada" ? r.solicitacaoId : null)).sort();
    assert.deepEqual(idsRetomados, [...ids].sort(), "o conjunto de solicitacoes retomadas deve ser exatamente o conjunto das 4 orfas inseridas, sem repeticao");

    for (const id of ids) {
      const documentos = await ctx.db.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM documentos_fiscais WHERE solicitacao_id = $1`,
        [id],
      );
      assert.equal(documentos.rows[0].total, "1", `solicitacao ${id} deve ter exatamente 1 documento`);
    }
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("Orfa (PG real) - retomada real cria documento AUTORIZADO e preserva a chave de idempotencia para consulta futura", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const chave = "orfa-pg-resultado-1";
    const solicitacaoId = await inserirSolicitacaoOrfa(ctx, chave);

    const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
    assert.equal(resultado.resultado, "retomada");
    if (resultado.resultado !== "retomada") return;
    assert.equal(resultado.documento.status, "autorizado");

    const { emitirDocumentoSimulado } = await import("../servicos/emissao.js");
    const reconsulta = await emitirDocumentoSimulado(
      ctx.db,
      ctx.provider,
      montarSolicitacao(ctx, { identificadorIdempotencia: chave }),
    );
    assert.equal(reconsulta.documentoId, resultado.documento.documentoId);
    assert.equal(reconsulta.reutilizadoPorIdempotencia, true);

    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM solicitacoes_emissao WHERE identificador_idempotencia = $1`,
      [chave],
    );
    assert.equal(total.rows[0].total, "1");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("Orfa (PG real) - solicitacao que ja esgotou MAX_TENTATIVAS_RECUPERACAO fica permanentemente fora da selecao, mesmo sob disputa concorrente", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const chave = "orfa-pg-esgotada-1";
    const input = montarSolicitacao(ctx, { identificadorIdempotencia: chave });
    const payloadHash = calcularPayloadHash(SolicitacaoEmissaoSchema.parse(input));
    await ctx.db.query(
      `INSERT INTO solicitacoes_emissao
         (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload, tentativas_recuperacao, criado_em)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, now() - interval '60 seconds')`,
      [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, chave, payloadHash, JSON.stringify(input), MAX_TENTATIVAS_RECUPERACAO],
    );

    const resultados = await Promise.all(
      Array.from({ length: 3 }, () => recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider)),
    );
    assert.ok(
      resultados.every((r) => r.resultado === "nenhuma_orfa_elegivel"),
      "nenhum worker deve retomar uma solicitacao que ja esgotou as tentativas",
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
