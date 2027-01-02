/**
 * Testes de `packages/database/src/operacional/conexaoOperacional.ts` (Etapa 4.1) - puros,
 * sem rede: so confirmam a validacao da URL e o objeto `ssl` efetivamente construido. Nunca
 * tenta conectar a um Postgres real (`Pool` do `pg` e preguicoso - construir/fechar sem
 * executar nenhum `query()` nunca abre uma conexao de rede).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  construirOpcoesPoolOperacional,
  criarPoolOperacional,
  encerrarPoolOperacional,
  ConexaoOperacionalInvalidaError,
} from "@motor-fiscal/database/dist/operacional/conexaoOperacional.js";

const URL_REMOTA_VALIDA = "postgres://usuario:senha@db.exemplo-remoto.com:5432/postgres";

test("rejeita URL malformada", () => {
  assert.throws(() => construirOpcoesPoolOperacional("isto nao e uma url"), ConexaoOperacionalInvalidaError);
});

test("rejeita esquema diferente de postgres:/postgresql:", () => {
  assert.throws(
    () => construirOpcoesPoolOperacional("mysql://usuario:senha@host:3306/banco"),
    ConexaoOperacionalInvalidaError,
  );
});

test("rejeita URL sem host", () => {
  assert.throws(() => construirOpcoesPoolOperacional("postgres:///banco"), ConexaoOperacionalInvalidaError);
});

for (const parametro of ["sslmode", "ssl", "sslcert", "sslkey", "sslrootcert", "sslnegotiation", "uselibpqcompat"]) {
  test(`rejeita a connection string quando contem o parametro "${parametro}" (evita que o 'pg' descarte nosso ssl explicito)`, () => {
    assert.throws(
      () => construirOpcoesPoolOperacional(`${URL_REMOTA_VALIDA}?${parametro}=qualquercoisa`),
      ConexaoOperacionalInvalidaError,
    );
  });
}

test("aceita um host REMOTO (nao-localhost) - prova de que nao herda a trava de conexaoTeste.ts", () => {
  const opcoes = construirOpcoesPoolOperacional(URL_REMOTA_VALIDA);
  assert.equal(opcoes.connectionString, URL_REMOTA_VALIDA);
});

test("ssl: rejectUnauthorized=true e servername=hostname (equivalente a verify-full) por padrao", () => {
  const opcoes = construirOpcoesPoolOperacional(URL_REMOTA_VALIDA);
  assert.equal(opcoes.ssl.rejectUnauthorized, true);
  assert.equal(opcoes.ssl.servername, "db.exemplo-remoto.com");
  assert.equal(opcoes.ssl.minVersion, "TLSv1.2");
  assert.equal("checkServerIdentity" in opcoes.ssl, false, "nunca deve sobrescrever checkServerIdentity");
});

test("ssl: aceita uma CA personalizada opcional", () => {
  const opcoes = construirOpcoesPoolOperacional(URL_REMOTA_VALIDA, { caPersonalizada: "-----BEGIN CERTIFICATE-----\nFICTICIO\n-----END CERTIFICATE-----" });
  assert.equal(opcoes.ssl.ca, "-----BEGIN CERTIFICATE-----\nFICTICIO\n-----END CERTIFICATE-----");
});

test("limites de pool e timeouts: defaults sensatos, e sobrescritos quando informados", () => {
  const padrao = construirOpcoesPoolOperacional(URL_REMOTA_VALIDA);
  assert.equal(padrao.max, 10);
  assert.equal(padrao.connectionTimeoutMillis, 10_000);
  assert.equal(padrao.idleTimeoutMillis, 30_000);
  assert.equal(padrao.statement_timeout, 30_000);

  const customizado = construirOpcoesPoolOperacional(URL_REMOTA_VALIDA, {
    maxConexoes: 3,
    timeoutConexaoMs: 1_000,
    timeoutOciosoMs: 2_000,
    timeoutComandoMs: 5_000,
  });
  assert.equal(customizado.max, 3);
  assert.equal(customizado.connectionTimeoutMillis, 1_000);
  assert.equal(customizado.idleTimeoutMillis, 2_000);
  assert.equal(customizado.statement_timeout, 5_000);
});

test("criarPoolOperacional/encerrarPoolOperacional: constroi e fecha sem tentar conectar (Pool e preguicoso)", async () => {
  const pool = criarPoolOperacional(URL_REMOTA_VALIDA);
  await encerrarPoolOperacional(pool);
});

test("mensagens de erro nunca incluem a senha da connection string", () => {
  try {
    construirOpcoesPoolOperacional(`${URL_REMOTA_VALIDA}?sslmode=require`);
    assert.fail("deveria ter lancado ConexaoOperacionalInvalidaError");
  } catch (erro) {
    assert.ok(!(erro as Error).message.includes("senha"));
  }
});
