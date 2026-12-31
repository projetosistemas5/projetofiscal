/**
 * Etapa 5.10, Bloco E - dois cenarios do contrato de resolucao que nenhum
 * teste existente cobria explicitamente (pg-mem - estado inserido
 * diretamente, ja que nao ha como deixar um documento preso em
 * 'pendente_retorno' para sempre so usando a API publica com o provider
 * mock, que sempre resolve de forma sincrona):
 *
 * 1) Uma chamada concorrente que esgota o prazo de espera enquanto o
 *    documento AINDA esta em 'pendente_retorno' (Situacao 2 -
 *    RELATORIO_DIAGNOSTICO_ETAPA_5_9.md, Bloco C, JANELA 2) nunca expõe esse
 *    status transitorio como se fosse definitivo - devolve sempre o mesmo
 *    placeholder "processando" (Etapa 5.10, Bloco A).
 * 2) recuperarUmaSolicitacaoOrfa() NUNCA toca uma solicitacao cujo
 *    documento_id ja esta preenchido, mesmo que esse documento esteja preso
 *    para sempre em 'pendente_retorno' - garantia ESTRUTURAL (a propria
 *    clausula WHERE documento_id IS NULL), nunca uma verificacao de estado em
 *    tempo de execucao: esta etapa NUNCA implementa reconciliacao/reautorizacao
 *    automatica de um documento potencialmente transmitido (Situacao 2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado, calcularPayloadHash } from "../servicos/emissao.js";
import { recuperarUmaSolicitacaoOrfa } from "../servicos/recuperacaoOrfas.js";
import { SolicitacaoEmissaoSchema } from "../servicos/tiposApi.js";
import { montarContextoTeste, montarSolicitacao } from "../testSupport/apoio.js";

async function inserirSolicitacaoComDocumentoPendenteRetorno(
  ctx: Awaited<ReturnType<typeof montarContextoTeste>>,
  chave: string,
) {
  const input = montarSolicitacao(ctx, { identificadorIdempotencia: chave });
  const payloadHash = calcularPayloadHash(SolicitacaoEmissaoSchema.parse(input));
  const solicitacao = await ctx.db.query<{ id: string }>(
    `INSERT INTO solicitacoes_emissao
       (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload, criado_em)
     VALUES ($1, $2, $3, $4, $5::jsonb, now() - interval '60 seconds')
     RETURNING id`,
    [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, chave, payloadHash, JSON.stringify(input)],
  );
  const solicitacaoId = solicitacao.rows[0].id;
  const documento = await ctx.db.query<{ id: string }>(
    `INSERT INTO documentos_fiscais
       (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status, xml, xml_assinado, cenario_simulado)
     VALUES ($1, $2, $3, 1, 999901, 'simulacao', $4, 'pendente_retorno', '<xml/>', '<xml/>', 'autorizacao')
     RETURNING id`,
    [solicitacaoId, ctx.seed.serieId, ctx.seed.estabelecimentoId, "7".repeat(44)],
  );
  await ctx.db.query(`UPDATE solicitacoes_emissao SET documento_id = $1 WHERE id = $2`, [documento.rows[0].id, solicitacaoId]);
  return { solicitacaoId, documentoId: documento.rows[0].id, input };
}

test("Contrato - timeout com documento ainda em 'pendente_retorno': devolve 'processando', NUNCA expõe o status transitorio bruto", async () => {
  const ctx = await montarContextoTeste();
  const chave = "contrato-timeout-pendente-retorno";
  const { input } = await inserirSolicitacaoComDocumentoPendenteRetorno(ctx, chave);

  const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, input);

  assert.equal(resultado.status, "processando", "nunca deve devolver 'pendente_retorno' como se fosse um estado final");
  assert.equal(resultado.documentoId, null, "nunca expõe um documentoId cujo resultado ainda nao foi aplicado");
  assert.equal(resultado.chaveAcesso, null);
  assert.equal(resultado.reutilizadoPorIdempotencia, true);
});

test("Contrato - recuperarUmaSolicitacaoOrfa NUNCA toca uma solicitacao com documento ja criado, mesmo preso para sempre em 'pendente_retorno' (nunca reautoriza um documento potencialmente transmitido)", async () => {
  const ctx = await montarContextoTeste();
  const chave = "contrato-nunca-reautoriza";
  const { solicitacaoId, documentoId } = await inserirSolicitacaoComDocumentoPendenteRetorno(ctx, chave);

  const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
  assert.deepEqual(resultado, { resultado: "nenhuma_orfa_elegivel" });

  // Confirmacao direta no banco: nada mudou - nem o documento original, nem a
  // contagem de tentativas de recuperacao (nunca foi sequer considerada elegivel).
  const documento = await ctx.db.query<{ status: string }>("SELECT status FROM documentos_fiscais WHERE id = $1", [documentoId]);
  assert.equal(documento.rows[0].status, "pendente_retorno", "o documento original nunca e tocado por recuperarUmaSolicitacaoOrfa");

  const linha = await ctx.db.query<{ tentativas_recuperacao: number }>(
    "SELECT tentativas_recuperacao FROM solicitacoes_emissao WHERE id = $1",
    [solicitacaoId],
  );
  assert.equal(linha.rows[0].tentativas_recuperacao, 0, "nunca e contabilizada uma tentativa de recuperacao para uma solicitacao que ja tem documento");

  const documentos = await ctx.db.query("SELECT * FROM documentos_fiscais WHERE solicitacao_id = $1", [solicitacaoId]);
  assert.equal(documentos.rows.length, 1, "nenhum segundo documento e criado");
});
