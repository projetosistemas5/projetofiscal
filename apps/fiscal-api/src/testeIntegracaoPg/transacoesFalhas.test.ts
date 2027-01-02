/**
 * Etapa 5.7, item E - transacoes e falhas contra PostgreSQL REAL: confirmada,
 * revertida, erro durante gravacao, falha apos criar solicitacao, falha apos
 * criar documento, interrupcao durante processamento da fila. Confirma que
 * nenhum desses cenarios deixa dado parcialmente inconsistente.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { recuperarUmaSolicitacaoOrfa } from "../servicos/recuperacaoOrfas.js";
import { montarSolicitacao } from "../testSupport/apoio.js";
import { montarContextoPgReal, encerrarContextoPgReal } from "./apoioPg.js";

test("E - transacao confirmada (COMMIT): dado fica visivel apos o commit", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const client = await ctx.db.connect();
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO empresas (cnpj_raiz, razao_social, regime_tributario) VALUES ('33333333', 'E - COMMIT LTDA', 3)`);
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    const r = await ctx.db.query(`SELECT 1 FROM empresas WHERE cnpj_raiz = '33333333'`);
    assert.equal(r.rows.length, 1);
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("E - transacao revertida (ROLLBACK): dado nunca fica visivel", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const client = await ctx.db.connect();
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO empresas (cnpj_raiz, razao_social, regime_tributario) VALUES ('44444444', 'E - ROLLBACK LTDA', 3)`);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
    const r = await ctx.db.query(`SELECT 1 FROM empresas WHERE cnpj_raiz = '44444444'`);
    assert.equal(r.rows.length, 0, "nada deve persistir apos ROLLBACK");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("E - erro no meio da transacao (segunda instrucao viola CHECK): a transacao inteira e abortada - um COMMIT emitido depois NAO reverte isso", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const client = await ctx.db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO empresas (cnpj_raiz, razao_social, regime_tributario) VALUES ('55555555', 'E - ERRO MEIO LTDA', 3)`,
      );
      await assert.rejects(
        client.query(
          `INSERT INTO estabelecimentos (empresa_id, cnpj, razao_social, inscricao_estadual, uf, codigo_ibge_municipio, endereco, ambiente_padrao)
           VALUES ((SELECT id FROM empresas WHERE cnpj_raiz = '55555555'), '55555555000100', 'E - ERRO MEIO ESTABELECIMENTO LTDA', '123', 'MG', '3106200', '{}'::jsonb, 'ambiente_invalido')`,
        ),
        /violates check constraint/i,
      );
      // ACHADO desta propria etapa (nao um bug de produto - uma confirmacao
      // de comportamento do Postgres): depois de um erro dentro do bloco, a
      // transacao fica "abortada" - MAS o comando COMMIT nesse estado NAO
      // lanca excecao. O proprio Postgres documenta que COMMIT sobre uma
      // transacao abortada atua como ROLLBACK (desfaz tudo), emitindo apenas
      // um WARNING, nunca um ERROR. Ou seja: o codigo de aplicacao NUNCA pode
      // concluir que uma transacao foi de fato persistida so porque o COMMIT
      // nao lancou excecao - precisa ter certeza de que nenhum comando
      // anterior falhou (e exatamente por isso que numeracao.ts usa
      // try/catch com ROLLBACK explicito, nunca confiando em "COMMIT nao
      // lancou erro").
      await assert.doesNotReject(client.query("COMMIT"));
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
    const r = await ctx.db.query(`SELECT 1 FROM empresas WHERE cnpj_raiz = '55555555'`);
    assert.equal(
      r.rows.length,
      0,
      "mesmo com o COMMIT nao tendo lancado excecao, nada persiste - o Postgres tratou como ROLLBACK, toda a transacao foi abortada",
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("E - falha simulada apos criar solicitacao (antes do documento): proxima tentativa com a mesma chave nao duplica nem reprocessa", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = montarSolicitacao(ctx, { identificadorIdempotencia: "falha-pos-solicitacao-1" });
    // Emite normalmente uma vez (cria solicitacao + documento), depois
    // "esquece" o vinculo - simula exatamente o estado que
    // emitirDocumentoSimulado deixaria para tras se o processo morresse logo
    // apos o INSERT em solicitacoes_emissao, antes de ligar o documento (ver
    // comentario em emissao.ts). Reaproveitar a MESMA solicitacao (em vez de
    // inserir uma linha manual com um payload_hash arbitrario) garante que o
    // hash bate exatamente com o que o proprio codigo calcularia.
    await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    await ctx.db.query(
      `UPDATE solicitacoes_emissao SET documento_id = NULL WHERE identificador_idempotencia = $1`,
      ["falha-pos-solicitacao-1"],
    );

    const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);

    assert.equal(resultado.status, "processando");
    assert.equal(resultado.documentoId, null);
    assert.equal(resultado.reutilizadoPorIdempotencia, true);

    const contagemSolicitacoes = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM solicitacoes_emissao WHERE identificador_idempotencia = $1`,
      ["falha-pos-solicitacao-1"],
    );
    assert.equal(contagemSolicitacoes.rows[0].total, "1", "nao deve criar uma segunda solicitacao");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("E - uma orfandade de VERDADE (nenhum documento jamais criado para a solicitacao) e recuperavel via recuperarUmaSolicitacaoOrfa (Etapa 5.10, Bloco C) - nunca duplica, produz o resultado fiscal final", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const chave = "falha-pos-solicitacao-recuperavel-1";
    // Diferente do teste anterior (que reaproveita uma emissao normal e so
    // desvincula o documento_id, deixando para tras um documento real que
    // AINDA aponta para a solicitacao via solicitacao_id) - aqui nenhum
    // documento e criado em momento algum: insercao direta, exatamente o
    // estado que ficaria se o processo morresse ENTRE o INSERT em
    // solicitacoes_emissao e qualquer tentativa de criar o documento (a
    // JANELA 1 que recuperacaoOrfas.ts foi feita para cobrir). Usar o mesmo
    // objeto de solicitacao para calcular o hash garante que uma reemissao
    // posterior com a MESMA chave bate exatamente com o payload_hash aqui.
    const solicitacao = montarSolicitacao(ctx, { identificadorIdempotencia: chave });
    const { calcularPayloadHash } = await import("../servicos/emissao.js");
    const { SolicitacaoEmissaoSchema } = await import("../servicos/tiposApi.js");
    const payloadHash = calcularPayloadHash(SolicitacaoEmissaoSchema.parse(solicitacao));
    await ctx.db.query(
      `INSERT INTO solicitacoes_emissao
         (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload, criado_em)
       VALUES ($1, $2, $3, $4, $5::jsonb, now() - interval '60 seconds')`,
      [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, chave, payloadHash, JSON.stringify(solicitacao)],
    );

    // Enquanto a orfa nao e retomada, o comportamento e exatamente o do teste
    // anterior: "processando", nunca um erro, nunca uma segunda solicitacao.
    const antesDaRecuperacao = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(antesDaRecuperacao.status, "processando");

    const recuperacao = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
    assert.equal(recuperacao.resultado, "retomada");
    if (recuperacao.resultado !== "retomada") return;
    assert.equal(recuperacao.documento.status, "autorizado", "a retomada deve produzir o resultado fiscal final, nunca ficar presa em 'processando'");

    const depoisDaRecuperacao = await emitirDocumentoSimulado(ctx.db, ctx.provider, solicitacao);
    assert.equal(depoisDaRecuperacao.documentoId, recuperacao.documento.documentoId);
    assert.equal(depoisDaRecuperacao.status, "autorizado");
    assert.equal(depoisDaRecuperacao.reutilizadoPorIdempotencia, true);

    const contagemDocumentos = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM documentos_fiscais d
       JOIN solicitacoes_emissao s ON s.id = d.solicitacao_id
       WHERE s.identificador_idempotencia = $1`,
      [chave],
    );
    assert.equal(contagemDocumentos.rows[0].total, "1", "a retomada criou o UNICO documento existente - a orfa original nunca chegou a criar nenhum");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("E - falha simulada apos criar documento (antes de obter o resultado do provider): documento fica persistido e consultavel em 'pendente_retorno'", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const solicitacao = await ctx.db.query<{ id: string }>(
      `INSERT INTO solicitacoes_emissao
         (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload)
       VALUES ($1, $2, 'falha-pos-documento-1', $3, '{}'::jsonb) RETURNING id`,
      [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, "3".repeat(64)],
    );
    const documento = await ctx.db.query<{ id: string }>(
      `INSERT INTO documentos_fiscais
         (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status, xml, xml_assinado)
       VALUES ($1, $2, $3, 1, 777, 'simulacao', $4, 'pendente_retorno', '<xml/>', '<xml/>')
       RETURNING id`,
      [solicitacao.rows[0].id, ctx.seed.serieId, ctx.seed.estabelecimentoId, "6".repeat(44)],
    );
    await ctx.db.query(`UPDATE solicitacoes_emissao SET documento_id = $1 WHERE id = $2`, [
      documento.rows[0].id,
      solicitacao.rows[0].id,
    ]);

    const r = await ctx.db.query<{ status: string }>(`SELECT status FROM documentos_fiscais WHERE id = $1`, [
      documento.rows[0].id,
    ]);
    assert.equal(r.rows[0].status, "pendente_retorno", "o documento criado antes da falha fica persistido e consultavel, nunca perdido");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("E - interrupcao durante processamento da fila: item preso em 'processando' nunca e reprocessado automaticamente (achado M1, confirmado contra Postgres real)", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const item = await ctx.db.query<{ id: string }>(
      `INSERT INTO fila_processamento (payload, status) VALUES ($1::jsonb, 'processando') RETURNING id`,
      [JSON.stringify({ tipo: "reprocessar_autorizacao", documentoId: "00000000-0000-0000-0000-000000000000", chaveAcesso: "0".repeat(44) })],
    );

    const { processarUmItemDaFila } = await import("../servicos/fila.js");
    const resultado = await processarUmItemDaFila(ctx.db, ctx.provider);
    assert.equal(
      resultado,
      "vazio",
      "processarUmItemDaFila so seleciona status='pendente' - um item preso em 'processando' (processo anterior interrompido) fica invisivel para sempre, confirmando o achado M1 (worker_id/locked_at/locked_until ainda nao implementados) tambem contra Postgres real",
    );

    const estadoFinal = await ctx.db.query<{ status: string }>(`SELECT status FROM fila_processamento WHERE id = $1`, [
      item.rows[0].id,
    ]);
    assert.equal(estadoFinal.rows[0].status, "processando", "o item preso permanece preso - nenhuma recuperacao automatica existe hoje");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
