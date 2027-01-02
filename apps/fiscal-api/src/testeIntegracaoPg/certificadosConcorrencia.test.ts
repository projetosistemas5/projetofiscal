/**
 * Concorrencia REAL (Etapa 3, secao 6/10/11) - duas substituicoes de certificado disparadas
 * ao mesmo tempo para o MESMO estabelecimento+ambiente, contra o mesmo pool PostgreSQL real.
 * Mesma ressalva metodologica de numeracaoConcorrente.test.ts: isto testa o comportamento de
 * locking de verdade do Postgres (pg_advisory_xact_lock), nao uma simulacao.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
} from "./apoioCertificadosPg.js";
import { gerarPfxFicticio, SENHA_PFX_FICTICIO } from "../testSupport/pfxFicticio.js";
import { substituirCertificado } from "../servicos/certificados.js";
import { ArmazenamentoCertificadosMemoria } from "../servicos/armazenamentoCertificados.js";
import { criarProvedorKekComChaveUnica } from "@motor-fiscal/fiscal-core";

test("duas substituicoes concorrentes para o mesmo estabelecimento+ambiente nunca deixam 2 ativos", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = criarProvedorKekComChaveUnica(randomBytes(32), 1);

    const entrada = (pfx: Buffer) => ({
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao" as const,
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx,
      senha: SENHA_PFX_FICTICIO,
    });

    const [resultadoA, resultadoB] = await Promise.allSettled([
      substituirCertificado(ctx.db, armazenamento, provedorKek, entrada(gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }))),
      substituirCertificado(ctx.db, armazenamento, provedorKek, entrada(gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }))),
    ]);

    assert.equal(resultadoA.status, "fulfilled");
    assert.equal(resultadoB.status, "fulfilled");

    const { rows } = await ctx.db.query<{ situacao: string }>(
      `SELECT situacao FROM certificados WHERE estabelecimento_id = $1 AND ambiente = 'homologacao'`,
      [ctx.seed.estabelecimentoId],
    );
    assert.equal(rows.length, 2);
    const ativos = rows.filter((r) => r.situacao === "ativo");
    assert.equal(ativos.length, 1, "exatamente um certificado deve ficar ativo ao final");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("5 substituicoes concorrentes resolvem em serie (advisory lock) e terminam com 1 ativo", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = criarProvedorKekComChaveUnica(randomBytes(32), 1);

    const chamadas = Array.from({ length: 5 }, () =>
      substituirCertificado(ctx.db, armazenamento, provedorKek, {
        estabelecimentoId: ctx.seed.estabelecimentoId,
        ambiente: "producao",
        cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
        pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
        senha: SENHA_PFX_FICTICIO,
      }),
    );

    const resultados = await Promise.allSettled(chamadas);
    assert.ok(resultados.every((r) => r.status === "fulfilled"));

    const { rows } = await ctx.db.query<{ situacao: string }>(
      `SELECT situacao FROM certificados WHERE estabelecimento_id = $1 AND ambiente = 'producao'`,
      [ctx.seed.estabelecimentoId],
    );
    assert.equal(rows.length, 5);
    assert.equal(rows.filter((r) => r.situacao === "ativo").length, 1);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});
