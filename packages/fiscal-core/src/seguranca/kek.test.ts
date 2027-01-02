import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  criarProvedorKekComChaveUnica,
  criarProvedorKekDeVariaveisDeAmbiente,
  decodificarKekBase64,
} from "./kek.js";
import { KekInvalidaError, KekVersaoIndisponivelError } from "./erros.js";

test("decodificarKekBase64 - aceita uma chave valida de 256 bits", () => {
  const chave = randomBytes(32);
  const decodificada = decodificarKekBase64(chave.toString("base64"));
  assert.ok(decodificada.equals(chave));
});

test("decodificarKekBase64 - rejeita KEK de tamanho invalido (curta e longa demais)", () => {
  assert.throws(() => decodificarKekBase64(randomBytes(16).toString("base64")), KekInvalidaError);
  assert.throws(() => decodificarKekBase64(randomBytes(48).toString("base64")), KekInvalidaError);
  assert.throws(() => decodificarKekBase64(""), KekInvalidaError);
});

test("decodificarKekBase64 - mensagem de erro nao expoe a KEK invalida", () => {
  const chaveInvalida = randomBytes(16);
  try {
    decodificarKekBase64(chaveInvalida.toString("base64"));
    assert.fail("deveria ter lancado KekInvalidaError");
  } catch (erro) {
    assert.ok(erro instanceof KekInvalidaError);
    assert.ok(!(erro as Error).message.includes(chaveInvalida.toString("base64")));
  }
});

test("criarProvedorKekComChaveUnica - obterPorVersao rejeita versao diferente da configurada", () => {
  const provedor = criarProvedorKekComChaveUnica(randomBytes(32), 1);
  assert.throws(() => provedor.obterPorVersao(2), KekVersaoIndisponivelError);
});

test("criarProvedorKekDeVariaveisDeAmbiente - carrega a versao ativa e versoes adicionais sob demanda", () => {
  const env = {
    FISCAL_KEK_VERSAO_ATIVA: "2",
    FISCAL_KEK_V1: randomBytes(32).toString("base64"),
    FISCAL_KEK_V2: randomBytes(32).toString("base64"),
  } as NodeJS.ProcessEnv;

  const provedor = criarProvedorKekDeVariaveisDeAmbiente(env);
  const ativa = provedor.obterAtiva();

  assert.equal(ativa.versao, 2);
  assert.equal(ativa.chave.toString("base64"), env.FISCAL_KEK_V2);
  assert.equal(provedor.obterPorVersao(1).toString("base64"), env.FISCAL_KEK_V1);
});

test("criarProvedorKekDeVariaveisDeAmbiente - rejeita quando a versao ativa nao esta configurada", () => {
  assert.throws(
    () => criarProvedorKekDeVariaveisDeAmbiente({} as NodeJS.ProcessEnv),
    KekInvalidaError,
  );
});

test("criarProvedorKekDeVariaveisDeAmbiente - rejeita versao inexistente (nao configurada)", () => {
  const env = {
    FISCAL_KEK_VERSAO_ATIVA: "1",
    FISCAL_KEK_V1: randomBytes(32).toString("base64"),
  } as NodeJS.ProcessEnv;

  const provedor = criarProvedorKekDeVariaveisDeAmbiente(env);
  assert.throws(() => provedor.obterPorVersao(99), KekVersaoIndisponivelError);
});
