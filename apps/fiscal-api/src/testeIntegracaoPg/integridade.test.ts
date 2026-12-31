/**
 * Etapa 5.7, item A - integridade do banco contra PostgreSQL REAL: tabelas,
 * PKs, FKs, UNIQUE, NOT NULL, CHECK e integridade referencial de verdade
 * (pg-mem aceita a sintaxe, mas nao impoe tudo da mesma forma - aqui e o
 * motor real quem rejeita).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarContextoPgReal, encerrarContextoPgReal } from "./apoioPg.js";

test("A - todas as 12 tabelas do schema simulado existem no banco real", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const r = await ctx.db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
    );
    const nomes = r.rows.map((l) => l.table_name);
    for (const esperada of [
      "empresas",
      "estabelecimentos",
      "produtos_fiscais",
      "sistemas_comerciais",
      "series",
      "numeracao_controle",
      "solicitacoes_emissao",
      "documentos_fiscais",
      "itens_documento",
      "eventos_fiscais",
      "protocolos_transmissao",
      "fila_processamento",
    ]) {
      assert.ok(nomes.includes(esperada), `tabela ${esperada} deveria existir`);
    }
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("A - FOREIGN KEY: inserir documento com estabelecimento_id inexistente e rejeitado", async () => {
  const ctx = await montarContextoPgReal();
  try {
    await assert.rejects(
      ctx.db.query(
        `INSERT INTO documentos_fiscais
           (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status)
         VALUES (gen_random_uuid(), $1, gen_random_uuid(), 1, 1, 'simulacao', $2, 'pendente_retorno')`,
        [ctx.seed.serieId, "9".repeat(44)],
      ),
      /violates foreign key constraint/i,
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("A - UNIQUE: duas series iguais (mesmo estabelecimento/modelo/serie) sao rejeitadas", async () => {
  const ctx = await montarContextoPgReal();
  try {
    await assert.rejects(
      ctx.db.query(`INSERT INTO series (estabelecimento_id, modelo, serie) VALUES ($1, '65', 1)`, [
        ctx.seed.estabelecimentoId,
      ]),
      /duplicate key value violates unique constraint/i,
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("A - NOT NULL: inserir empresa sem razao_social e rejeitado", async () => {
  const ctx = await montarContextoPgReal();
  try {
    await assert.rejects(
      ctx.db.query(`INSERT INTO empresas (cnpj_raiz, regime_tributario) VALUES ('22222222', 3)`),
      /null value in column "razao_social"/i,
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("A - CHECK: status fora da lista permitida em documentos_fiscais e rejeitado", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = await ctx.db.query<{ id: string }>(
      `INSERT INTO solicitacoes_emissao
         (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload)
       VALUES ($1, $2, 'chk-status-1', $3, '{}'::jsonb) RETURNING id`,
      [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, "0".repeat(64)],
    );
    await assert.rejects(
      ctx.db.query(
        `INSERT INTO documentos_fiscais
           (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status)
         VALUES ($1, $2, $3, 1, 1, 'simulacao', $4, 'status_invalido_inventado')`,
        [solicitacao.rows[0].id, ctx.seed.serieId, ctx.seed.estabelecimentoId, "8".repeat(44)],
      ),
      /violates check constraint/i,
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("A - CHECK: ambiente diferente de 'simulacao' em documentos_fiscais e rejeitado (nunca homologacao/producao neste banco)", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = await ctx.db.query<{ id: string }>(
      `INSERT INTO solicitacoes_emissao
         (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload)
       VALUES ($1, $2, 'chk-ambiente-1', $3, '{}'::jsonb) RETURNING id`,
      [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, "1".repeat(64)],
    );
    await assert.rejects(
      ctx.db.query(
        `INSERT INTO documentos_fiscais
           (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status)
         VALUES ($1, $2, $3, 1, 2, 'producao', $4, 'pendente_retorno')`,
        [solicitacao.rows[0].id, ctx.seed.serieId, ctx.seed.estabelecimentoId, "7".repeat(44)],
      ),
      /violates check constraint/i,
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("A - CHECK (Etapa 5.8, achado M6): cenario_simulado invalido em documentos_fiscais e rejeitado contra PostgreSQL real", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = await ctx.db.query<{ id: string }>(
      `INSERT INTO solicitacoes_emissao
         (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload)
       VALUES ($1, $2, 'chk-cenario-1', $3, '{}'::jsonb) RETURNING id`,
      [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, "4".repeat(64)],
    );
    await assert.rejects(
      ctx.db.query(
        `INSERT INTO documentos_fiscais
           (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status, cenario_simulado)
         VALUES ($1, $2, $3, 1, 1, 'simulacao', $4, 'pendente_retorno', 'cenario_invalido_de_teste')`,
        [solicitacao.rows[0].id, ctx.seed.serieId, ctx.seed.estabelecimentoId, "6".repeat(44)],
      ),
      /violates check constraint/i,
    );

    // Diferente do pg-mem (limitacao confirmada e documentada em
    // docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md): contra PostgreSQL real,
    // omitir cenario_simulado (NULL) passa normalmente pela CHECK - nunca e
    // tratado como invalido. Semantica SQL padrao: uma CHECK so falha quando
    // a expressao da FALSE, nunca quando da NULL.
    await assert.doesNotReject(
      ctx.db.query(
        `INSERT INTO documentos_fiscais
           (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status)
         VALUES ($1, $2, $3, 1, 2, 'simulacao', $4, 'pendente_retorno')`,
        [solicitacao.rows[0].id, ctx.seed.serieId, ctx.seed.estabelecimentoId, "5".repeat(44)],
      ),
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("A - integridade referencial: apagar uma empresa referenciada por estabelecimento e rejeitado", async () => {
  const ctx = await montarContextoPgReal();
  try {
    await assert.rejects(
      ctx.db.query(`DELETE FROM empresas WHERE id = $1`, [ctx.seed.empresaId]),
      /violates foreign key constraint/i,
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
