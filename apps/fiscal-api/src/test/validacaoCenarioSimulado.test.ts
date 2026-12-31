/**
 * Etapa 5.8, achado M6 (RELATORIO_AUDITORIA_ETAPA_5_5.md): valida que (1)
 * todo valor de CENARIOS_SIMULADOS e aceito pelo mock sem lancar erro, (2) um
 * cenario desconhecido gera CenarioSimuladoInvalidoError explicito - nunca
 * resolvido silenciosamente para autorizacao/rejeicao/erro_comunicacao - e
 * (3) a CHECK de documentos_fiscais.cenario_simulado rejeita um valor
 * invalido inserido diretamente, aqui contra pg-mem.
 *
 * IMPORTANTE (limitacao confirmada nesta etapa - ver
 * docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md): pg-mem aplica corretamente
 * esta CHECK para um valor NAO-NULO invalido (confirmado abaixo), mas trata
 * incorretamente um valor NULL como violacao da CHECK (deveria passar, por
 * semantica padrao de SQL - NULL nunca viola uma CHECK). Como a aplicacao
 * nunca escreve NULL nesta coluna (emissao.ts sempre usa
 * `input.cenarioSimulado ?? "autorizacao"`), esse bug do pg-mem nao e
 * exercitado por nenhum teste existente - a prova do comportamento correto
 * com NULL fica a cargo do teste equivalente contra PostgreSQL real
 * (apps/fiscal-api/src/testeIntegracaoPg/integridade.test.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MockFiscalAuthorizationProvider,
  CENARIOS_SIMULADOS,
  CenarioSimuladoInvalidoError,
  type CenarioSimulado,
} from "@motor-fiscal/fiscal-core";
import { criarBancoSimulado } from "@motor-fiscal/database";
import { seedEmissorFicticio } from "../seedFicticio.js";

test("M6 - cada valor de CENARIOS_SIMULADOS e aceito pelo mock sem lancar erro", async () => {
  const provider = new MockFiscalAuthorizationProvider();
  for (const cenario of CENARIOS_SIMULADOS) {
    const resultado = await provider.autorizar({
      chaveAcesso: "0".repeat(44),
      xmlAssinado: "<xml/>",
      ambiente: "simulacao",
      cenarioSimulado: cenario,
    });
    assert.ok(
      ["autorizado", "rejeitado", "erro_comunicacao"].includes(resultado.tipo),
      `cenario "${cenario}" deve resultar em um tipo de resultado valido - obtido "${resultado.tipo}"`,
    );
  }
});

test("M6 - cenario simulado desconhecido gera CenarioSimuladoInvalidoError explicito, nunca resolve para sucesso", async () => {
  const provider = new MockFiscalAuthorizationProvider();
  await assert.rejects(
    provider.autorizar({
      chaveAcesso: "0".repeat(44),
      xmlAssinado: "<xml/>",
      ambiente: "simulacao",
      cenarioSimulado: "cenario_inventado_que_nao_existe" as CenarioSimulado,
    }),
    CenarioSimuladoInvalidoError,
  );
});

test("M6 - cenario_simulado invalido inserido diretamente no pg-mem e rejeitado pela CHECK", async () => {
  const { pool } = criarBancoSimulado();
  const seed = await seedEmissorFicticio(pool);
  const hashFicticio = "0".repeat(64);
  const solicitacao = await pool.query<{ id: string }>(
    `INSERT INTO solicitacoes_emissao
       (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload)
     VALUES ($1, $2, 'teste-m6-pgmem', $3, '{}'::jsonb)
     RETURNING id`,
    [seed.sistemaComercialId, seed.estabelecimentoId, hashFicticio],
  );

  await assert.rejects(
    pool.query(
      `INSERT INTO documentos_fiscais
         (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente,
          chave_acesso, status, cenario_simulado)
       VALUES ($1, $2, $3, 1, 1, 'simulacao', $4, 'pendente_retorno', 'cenario_invalido_de_teste')`,
      [solicitacao.rows[0].id, seed.serieId, seed.estabelecimentoId, "5".repeat(44)],
    ),
    /check constraint/i,
    "o pg-mem deve rejeitar um valor de cenario_simulado fora de CENARIOS_SIMULADOS",
  );

  const existentes = await pool.query("SELECT 1 FROM documentos_fiscais WHERE solicitacao_id = $1", [
    solicitacao.rows[0].id,
  ]);
  assert.equal(existentes.rows.length, 0, "nenhum documento com cenario invalido deve persistir");

  // Confirma tambem que um valor VALIDO (nao-nulo) continua passando normalmente.
  await assert.doesNotReject(
    pool.query(
      `INSERT INTO documentos_fiscais
         (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente,
          chave_acesso, status, cenario_simulado)
       VALUES ($1, $2, $3, 1, 1, 'simulacao', $4, 'pendente_retorno', 'autorizacao')`,
      [solicitacao.rows[0].id, seed.serieId, seed.estabelecimentoId, "5".repeat(44)],
    ),
  );
});
