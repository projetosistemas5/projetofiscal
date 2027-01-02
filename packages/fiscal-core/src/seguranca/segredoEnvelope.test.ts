import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { cifrarSegredoEnvelope, decifrarSegredoEnvelope, type EnvelopeCifrado } from "./segredoEnvelope.js";
import { criarProvedorKekComChaveUnica } from "./kek.js";
import { FalhaAutenticacaoError } from "./erros.js";
import { TAMANHO_CHAVE_AES_256_BYTES } from "./aesGcm.js";

const CSC_FICTICIO = Buffer.from("csc-ficticio-0123456789abcdef", "utf8");

function criarProvedorDeTeste() {
  return criarProvedorKekComChaveUnica(randomBytes(TAMANHO_CHAVE_AES_256_BYTES), 1);
}

test("cifrarSegredoEnvelope/decifrarSegredoEnvelope preservam o conteudo original", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = { cscId: randomUUID(), estabelecimentoId: randomUUID(), ambiente: "homologacao" };

  const cifrado = cifrarSegredoEnvelope(provedor, contexto, CSC_FICTICIO);
  const decifrado = decifrarSegredoEnvelope(provedor, contexto, cifrado);

  assert.ok(decifrado.equals(CSC_FICTICIO));
});

test("duas cifragens do mesmo segredo produzem resultados diferentes", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = { cscId: randomUUID(), estabelecimentoId: randomUUID(), ambiente: "homologacao" };

  const a = cifrarSegredoEnvelope(provedor, contexto, CSC_FICTICIO);
  const b = cifrarSegredoEnvelope(provedor, contexto, CSC_FICTICIO);

  assert.notEqual(a.conteudoCriptografado, b.conteudoCriptografado);
  assert.notEqual(a.dekCriptografada, b.dekCriptografada);
});

test("descriptografar com um contexto diferente do usado na cifragem falha (AAD)", () => {
  const provedor = criarProvedorDeTeste();
  const contextoA = { cscId: randomUUID(), estabelecimentoId: randomUUID(), ambiente: "homologacao" };
  const contextoB = { cscId: randomUUID(), estabelecimentoId: randomUUID(), ambiente: "homologacao" };

  const cifrado = cifrarSegredoEnvelope(provedor, contextoA, CSC_FICTICIO);

  assert.throws(() => decifrarSegredoEnvelope(provedor, contextoB, cifrado), FalhaAutenticacaoError);
});

test("descriptografar com ambiente diferente (mesmo cscId/estabelecimentoId) falha (AAD)", () => {
  const provedor = criarProvedorDeTeste();
  const base = { cscId: randomUUID(), estabelecimentoId: randomUUID(), ambiente: "homologacao" };
  const cifrado = cifrarSegredoEnvelope(provedor, base, CSC_FICTICIO);

  assert.throws(
    () => decifrarSegredoEnvelope(provedor, { ...base, ambiente: "producao" }, cifrado),
    FalhaAutenticacaoError,
  );
});

test("adulterar conteudoCriptografado e detectado", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = { cscId: randomUUID(), estabelecimentoId: randomUUID(), ambiente: "homologacao" };
  const cifrado = cifrarSegredoEnvelope(provedor, contexto, CSC_FICTICIO);

  const bytes = Buffer.from(cifrado.conteudoCriptografado, "base64");
  bytes[0] = bytes[0] ^ 0xff;
  const adulterado: EnvelopeCifrado = { ...cifrado, conteudoCriptografado: bytes.toString("base64") };

  assert.throws(() => decifrarSegredoEnvelope(provedor, contexto, adulterado), FalhaAutenticacaoError);
});
