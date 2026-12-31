/**
 * Teste isolado de constraint do schema de simulacao (Etapa 5.6, achado M3):
 * nao passa pelo fluxo de emissao - insere diretamente via SQL para provar
 * que o PROPRIO BANCO recusa um segundo documento para a mesma solicitacao,
 * independente da logica de aplicacao.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarBancoSimulado } from "@motor-fiscal/database";
import { seedEmissorFicticio } from "../seedFicticio.js";

test("M3 - UNIQUE(solicitacao_id) em documentos_fiscais rejeita um segundo documento para a mesma solicitacao", async () => {
  const { pool } = criarBancoSimulado();
  const seed = await seedEmissorFicticio(pool);

  // pg-mem nao implementa a funcao repeat() (limitacao confirmada nesta
  // rodada, alem de FOR UPDATE SKIP LOCKED e gen_random_uuid ja documentadas
  // em docs/ETAPA_5_5_SIMULACAO_FISCAL.md) - hash ficticio literal em vez de
  // repeat('0', 64).
  const hashFicticio = "0".repeat(64);
  const solicitacao = await pool.query<{ id: string }>(
    `INSERT INTO solicitacoes_emissao
       (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload)
     VALUES ($1, $2, 'teste-m3', $3, '{}'::jsonb)
     RETURNING id`,
    [seed.sistemaComercialId, seed.estabelecimentoId, hashFicticio],
  );
  const solicitacaoId = solicitacao.rows[0].id;

  const inserirDocumento = (numero: number) =>
    pool.query(
      `INSERT INTO documentos_fiscais
         (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente,
          chave_acesso, status, cenario_simulado)
       VALUES ($1, $2, $3, 1, $4, 'simulacao', $5, 'pendente_retorno', 'autorizacao')`,
      [solicitacaoId, seed.serieId, seed.estabelecimentoId, numero, String(numero).padStart(44, "0")],
    );

  await inserirDocumento(1);

  await assert.rejects(
    () => inserirDocumento(2),
    /solicitacao_id|unique|duplicate/i,
    "um segundo documento para a mesma solicitacao deve ser rejeitado pelo banco",
  );

  const documentos = await pool.query("SELECT * FROM documentos_fiscais WHERE solicitacao_id = $1", [
    solicitacaoId,
  ]);
  assert.equal(documentos.rows.length, 1);
});
