import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  cifrarAesGcm,
  decifrarAesGcm,
  TAMANHO_CHAVE_AES_256_BYTES,
} from "./aesGcm.js";
import { DadosCriptografadosInvalidosError, FalhaAutenticacaoError } from "./erros.js";

test("cifrarAesGcm/decifrarAesGcm - ida e volta preserva o conteudo original", () => {
  const chave = randomBytes(TAMANHO_CHAVE_AES_256_BYTES);
  const original = Buffer.from("conteudo ficticio de teste", "utf8");

  const cifrado = cifrarAesGcm(chave, original);
  const decifrado = decifrarAesGcm(chave, cifrado, "teste");

  assert.ok(decifrado.equals(original));
});

test("cifrarAesGcm - duas cifragens do mesmo conteudo com a mesma chave geram resultados diferentes", () => {
  const chave = randomBytes(TAMANHO_CHAVE_AES_256_BYTES);
  const original = Buffer.from("mesmo conteudo", "utf8");

  const primeira = cifrarAesGcm(chave, original);
  const segunda = cifrarAesGcm(chave, original);

  assert.notEqual(primeira.iv.toString("hex"), segunda.iv.toString("hex"));
  assert.notEqual(primeira.textoCifrado.toString("hex"), segunda.textoCifrado.toString("hex"));
});

test("decifrarAesGcm - detecta adulteracao do texto cifrado", () => {
  const chave = randomBytes(TAMANHO_CHAVE_AES_256_BYTES);
  const cifrado = cifrarAesGcm(chave, Buffer.from("dado sensivel ficticio", "utf8"));

  const adulterado = Buffer.from(cifrado.textoCifrado);
  adulterado[0] = adulterado[0] ^ 0xff;

  assert.throws(
    () => decifrarAesGcm(chave, { ...cifrado, textoCifrado: adulterado }, "teste-adulteracao"),
    FalhaAutenticacaoError,
  );
});

test("decifrarAesGcm - rejeita chave de tamanho invalido sem expor a chave na mensagem", () => {
  const chaveInvalida = randomBytes(16);
  const chaveValida = randomBytes(TAMANHO_CHAVE_AES_256_BYTES);
  const cifrado = cifrarAesGcm(chaveValida, Buffer.from("x"));

  assert.throws(() => decifrarAesGcm(chaveInvalida, cifrado, "teste"), (erro: unknown) => {
    assert.ok(erro instanceof DadosCriptografadosInvalidosError);
    assert.ok(!(erro as Error).message.includes(chaveInvalida.toString("base64")));
    return true;
  });
});

test("decifrarAesGcm - rejeita IV e tag com tamanho invalido (dado malformado)", () => {
  const chave = randomBytes(TAMANHO_CHAVE_AES_256_BYTES);
  const cifrado = cifrarAesGcm(chave, Buffer.from("x"));

  assert.throws(
    () => decifrarAesGcm(chave, { ...cifrado, iv: Buffer.alloc(4) }, "teste"),
    DadosCriptografadosInvalidosError,
  );
  assert.throws(
    () => decifrarAesGcm(chave, { ...cifrado, tagAutenticacao: Buffer.alloc(4) }, "teste"),
    DadosCriptografadosInvalidosError,
  );
});
