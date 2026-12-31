/**
 * Etapa 5.7, item D - isolamento multiempresa contra PostgreSQL REAL.
 *
 * Testa isolamento de DADOS (consultas por empresa/estabelecimento nunca
 * cruzam), nao autorizacao HTTP - A1 (autenticacao) continua pendente e fora
 * do escopo desta etapa (ver RELATORIO_AUDITORIA_ETAPA_5_5.md). RLS tambem
 * nao e testado aqui: o schema simulado nunca teve RLS (so existe nas
 * migrations reais do Supabase, fora do escopo local desta etapa).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { montarSolicitacao } from "../testSupport/apoio.js";
import { montarContextoPgReal, encerrarContextoPgReal, semearSegundaEmpresa } from "./apoioPg.js";

test("D - duas empresas ficticias independentes: documentos permanecem vinculados a empresa/estabelecimento corretos", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const segunda = await semearSegundaEmpresa(ctx.db);

    const solicitacaoEmpresa1 = montarSolicitacao(ctx, { identificadorIdempotencia: "isolamento-empresa-1" });
    const resultado1 = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacaoEmpresa1);

    // Passa o ctx da PRIMEIRA empresa so para satisfazer o tipo (seus valores
    // default sao irrelevantes aqui) - os 3 campos abaixo sao todos
    // sobrescritos para apontar para a SEGUNDA empresa.
    const solicitacaoEmpresa2 = montarSolicitacao(ctx, {
      sistemaComercialId: segunda.sistemaComercialId,
      estabelecimentoId: segunda.estabelecimentoId,
      serieId: segunda.serieId,
      identificadorIdempotencia: "isolamento-empresa-2",
    });
    const resultado2 = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacaoEmpresa2);

    assert.notEqual(resultado1.documentoId, resultado2.documentoId);

    const docEmpresa1 = await ctx.db.query<{ estabelecimento_id: string }>(
      `SELECT estabelecimento_id FROM documentos_fiscais WHERE id = $1`,
      [resultado1.documentoId],
    );
    const docEmpresa2 = await ctx.db.query<{ estabelecimento_id: string }>(
      `SELECT estabelecimento_id FROM documentos_fiscais WHERE id = $1`,
      [resultado2.documentoId],
    );
    assert.equal(docEmpresa1.rows[0].estabelecimento_id, ctx.seed.estabelecimentoId);
    assert.equal(docEmpresa2.rows[0].estabelecimento_id, segunda.estabelecimentoId);
    assert.notEqual(docEmpresa1.rows[0].estabelecimento_id, docEmpresa2.rows[0].estabelecimento_id);

    // Consulta "por empresa" (join explicito, equivalente ao que uma consulta
    // real filtrada por estabelecimento faria) nunca traz o documento da outra empresa.
    const documentosDaEmpresa1 = await ctx.db.query<{ id: string }>(
      `SELECT d.id FROM documentos_fiscais d
       JOIN estabelecimentos e ON e.id = d.estabelecimento_id
       WHERE e.empresa_id = $1`,
      [ctx.seed.empresaId],
    );
    assert.ok(documentosDaEmpresa1.rows.every((r) => r.id !== resultado2.documentoId));
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("D - numeracao de series em estabelecimentos de empresas diferentes nunca interfere entre si", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const segunda = await semearSegundaEmpresa(ctx.db);

    const { obterProximoNumeroAtomico } = await import("../servicos/numeracao.js");
    await obterProximoNumeroAtomico(ctx.db, ctx.seed.serieId, "simulacao");
    await obterProximoNumeroAtomico(ctx.db, ctx.seed.serieId, "simulacao");
    const numeroEmpresa2 = await obterProximoNumeroAtomico(ctx.db, segunda.serieId, "simulacao");

    assert.equal(
      numeroEmpresa2.numero,
      1,
      "a serie da segunda empresa comeca do zero - as duas emissoes da primeira empresa nao afetam sua contagem",
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("D - produtos ficticios de uma empresa nao sao visiveis/reutilizaveis por outra (codigo_interno so e UNIQUE por empresa)", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const segunda = await semearSegundaEmpresa(ctx.db);
    // seedEmissorFicticio() ja insere, para CADA empresa que semeia, um
    // produto com codigo_interno='PROD-FICTICIO-001' (ver seedFicticio.ts) -
    // ou seja, as duas empresas (ctx.seed e segunda) ja tem, cada uma, sua
    // propria linha com esse MESMO codigo_interno. O fato de nenhuma das duas
    // chamadas de seedEmissorFicticio() ter lancado erro ja e, por si so, a
    // prova de que o UNIQUE e por empresa_id, nao global - confirma com uma
    // consulta direta, sem precisar inserir de novo (o que colidiria com o
    // que o proprio seed ja inseriu).
    const comMesmoCodigo = await ctx.db.query<{ empresa_id: string }>(
      `SELECT empresa_id FROM produtos_fiscais WHERE codigo_interno = 'PROD-FICTICIO-001' ORDER BY empresa_id`,
    );
    assert.equal(comMesmoCodigo.rows.length, 2, "cada empresa deve ter sua propria linha com o mesmo codigo_interno");
    const empresasComCodigo = new Set(comMesmoCodigo.rows.map((r) => r.empresa_id));
    assert.deepEqual(
      [...empresasComCodigo].sort(),
      [ctx.seed.empresaId, segunda.empresaId].sort(),
      "as duas linhas pertencem cada uma a sua propria empresa - nenhum cruzamento",
    );

    // Mas repetir o MESMO codigo_interno DENTRO da mesma empresa (que ja o tem, via seed) e rejeitado.
    await assert.rejects(
      ctx.db.query(
        `INSERT INTO produtos_fiscais (empresa_id, codigo_interno, ncm, origem, cfop_padrao, unidade)
         VALUES ($1, 'PROD-FICTICIO-001', '61091000', 0, '5102', 'UN')`,
        [segunda.empresaId],
      ),
      /duplicate key value violates unique constraint/i,
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
