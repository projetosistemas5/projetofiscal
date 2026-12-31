/**
 * Etapa 5.10, Bloco C (Situacao 1 - RELATORIO_DIAGNOSTICO_ETAPA_5_9.md, Bloco
 * C, JANELA 1): recuperacaoOrfas.ts contra pg-mem. Cobre o que pg-mem
 * consegue exercitar de verdade (single-threaded - nunca ha concorrencia
 * real aqui, ver limitacao documentada em emissao.ts); o protocolo de
 * reivindicacao sob concorrencia REAL (dois workers simultaneos) e testado
 * a parte, contra PostgreSQL real.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  recuperarUmaSolicitacaoOrfa,
  MAX_TENTATIVAS_RECUPERACAO,
} from "../servicos/recuperacaoOrfas.js";
import { calcularPayloadHash } from "../servicos/emissao.js";
import { SolicitacaoEmissaoSchema } from "../servicos/tiposApi.js";
import { montarContextoTeste, montarSolicitacao } from "../testSupport/apoio.js";

/**
 * Insere diretamente uma linha "orfa" em solicitacoes_emissao (documento_id
 * NULL) - simula o estado em que o processo que criou a solicitacao morreu
 * ANTES de criar/vincular qualquer documento (nenhum XML chegou a existir).
 * payload_hash usa o calculo REAL (calcularPayloadHash) para que, se o teste
 * depois reemitir com a mesma chave/conteudo, a comparacao de hash em
 * registrarOuRecuperarSolicitacao bata exatamente como bateria em producao -
 * recuperarUmaSolicitacaoOrfa em si nunca confere payload_hash.
 */
async function inserirSolicitacaoOrfa(
  ctx: Awaited<ReturnType<typeof montarContextoTeste>>,
  opcoes: { chave: string; tentativasRecuperacao?: number; criadaHaMs?: number },
) {
  const input = montarSolicitacao(ctx, { identificadorIdempotencia: opcoes.chave });
  const payloadHash = calcularPayloadHash(SolicitacaoEmissaoSchema.parse(input));
  const r = await ctx.db.query<{ id: string }>(
    `INSERT INTO solicitacoes_emissao
       (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload, tentativas_recuperacao, criado_em)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, now() - ($7 || ' milliseconds')::interval)
     RETURNING id`,
    [
      ctx.seed.sistemaComercialId,
      ctx.seed.estabelecimentoId,
      opcoes.chave,
      payloadHash,
      JSON.stringify(input),
      opcoes.tentativasRecuperacao ?? 0,
      String(opcoes.criadaHaMs ?? 60_000),
    ],
  );
  return r.rows[0].id;
}

test("Orfa - 1: solicitacao orfa elegivel e retomada, cria exatamente 1 documento e vincula documento_id", async () => {
  const ctx = await montarContextoTeste();
  const solicitacaoId = await inserirSolicitacaoOrfa(ctx, { chave: "orfa-1" });

  const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);

  assert.equal(resultado.resultado, "retomada");
  if (resultado.resultado !== "retomada") return;
  assert.equal(resultado.solicitacaoId, solicitacaoId);
  assert.equal(resultado.documento.status, "autorizado");

  const linha = await ctx.db.query<{ documento_id: string; tentativas_recuperacao: number }>(
    "SELECT documento_id, tentativas_recuperacao FROM solicitacoes_emissao WHERE id = $1",
    [solicitacaoId],
  );
  assert.equal(linha.rows[0].documento_id, resultado.documento.documentoId);
  assert.equal(linha.rows[0].tentativas_recuperacao, 1);

  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais WHERE solicitacao_id = $1", [solicitacaoId]);
  assert.equal(documentos.rows.length, 1, "nunca deve criar mais de um documento para a mesma solicitacao (M3)");
});

test("Orfa - 2: nenhuma solicitacao orfa no banco -> nenhuma_orfa_elegivel", async () => {
  const ctx = await montarContextoTeste();
  const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
  assert.deepEqual(resultado, { resultado: "nenhuma_orfa_elegivel" });
});

test("Orfa - 3: solicitacao recem-criada (mais nova que o limiar) nunca e tratada como orfa - protege chamadas normais em andamento", async () => {
  const ctx = await montarContextoTeste();
  await inserirSolicitacaoOrfa(ctx, { chave: "orfa-3", criadaHaMs: 0 });

  // limiar padrao (5000ms) - a linha acima foi "criada" ha 0ms, nunca elegivel.
  const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
  assert.deepEqual(resultado, { resultado: "nenhuma_orfa_elegivel" });
});

test("Orfa - 4: solicitacao que ja esgotou MAX_TENTATIVAS_RECUPERACAO nunca e retomada de novo", async () => {
  const ctx = await montarContextoTeste();
  await inserirSolicitacaoOrfa(ctx, { chave: "orfa-4", tentativasRecuperacao: MAX_TENTATIVAS_RECUPERACAO });

  const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
  assert.deepEqual(resultado, { resultado: "nenhuma_orfa_elegivel" });
});

test("Orfa - 5: chave de idempotencia e preservada - reemitir com a mesma chave apos a retomada devolve o mesmo documento, nunca duplica", async () => {
  const ctx = await montarContextoTeste();
  const chave = "orfa-5";
  await inserirSolicitacaoOrfa(ctx, { chave });

  const retomada = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
  assert.equal(retomada.resultado, "retomada");
  if (retomada.resultado !== "retomada") return;

  const { emitirDocumentoSimulado } = await import("../servicos/emissao.js");
  const reemissao = await emitirDocumentoSimulado(
    ctx.db,
    ctx.provider,
    montarSolicitacao(ctx, { identificadorIdempotencia: chave }),
  );

  assert.equal(reemissao.documentoId, retomada.documento.documentoId);
  assert.equal(reemissao.reutilizadoPorIdempotencia, true);
  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais");
  assert.equal(documentos.rows.length, 1);
});

test("Orfa - 6: processa uma orfa por chamada (LIMIT 1), da mais antiga para a mais nova", async () => {
  const ctx = await montarContextoTeste();
  const idMaisAntiga = await inserirSolicitacaoOrfa(ctx, { chave: "orfa-6-a", criadaHaMs: 120_000 });
  const idMaisNova = await inserirSolicitacaoOrfa(ctx, { chave: "orfa-6-b", criadaHaMs: 60_000 });

  const primeira = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
  assert.equal(primeira.resultado, "retomada");
  if (primeira.resultado === "retomada") assert.equal(primeira.solicitacaoId, idMaisAntiga);

  const segunda = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
  assert.equal(segunda.resultado, "retomada");
  if (segunda.resultado === "retomada") assert.equal(segunda.solicitacaoId, idMaisNova);

  const terceira = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
  assert.deepEqual(terceira, { resultado: "nenhuma_orfa_elegivel" });
});
