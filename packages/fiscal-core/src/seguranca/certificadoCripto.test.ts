/**
 * Testes do modulo de criptografia envelope de certificados. Cada bloco abaixo referencia,
 * por numero, o item correspondente da lista de "Testes obrigatorios" da Etapa 2 (mais os
 * testes de AAD, acrescentados na Etapa 3, secao 9). Todos usam apenas dados ficticios e
 * chaves temporarias geradas no proprio teste - nunca uma KEK real.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import {
  criptografarCertificado,
  descriptografarCertificado,
  gerarDek,
  type CertificadoCriptografado,
  type ContextoCertificado,
} from "./certificadoCripto.js";
import { criarProvedorKekComChaveUnica } from "./kek.js";
import {
  DadosCriptografadosInvalidosError,
  FalhaAutenticacaoError,
  KekInvalidaError,
  KekVersaoIndisponivelError,
} from "./erros.js";
import { TAMANHO_CHAVE_AES_256_BYTES } from "./aesGcm.js";

const PFX_FICTICIO = Buffer.from("bytes-ficticios-de-um-pfx-apenas-para-teste", "utf8");
const SENHA_FICTICIA = "senha-ficticia-123";

function criarProvedorDeTeste() {
  return criarProvedorKekComChaveUnica(randomBytes(TAMANHO_CHAVE_AES_256_BYTES), 1);
}

function criarContextoDeTeste(parcial: Partial<ContextoCertificado> = {}): ContextoCertificado {
  return {
    certificadoId: randomUUID(),
    estabelecimentoId: randomUUID(),
    ambiente: "homologacao",
    ...parcial,
  };
}

// 1. Gerar uma DEK valida.
test("1. gerarDek produz uma chave aleatoria de 256 bits", () => {
  const dekA = gerarDek();
  const dekB = gerarDek();
  assert.equal(dekA.length, TAMANHO_CHAVE_AES_256_BYTES);
  assert.notEqual(dekA.toString("hex"), dekB.toString("hex"));
});

// 2, 3 e 4. Criptografar/descriptografar PFX e senha ficticios; dado descriptografado identico ao original.
test("2-4. criptografarCertificado/descriptografarCertificado preservam PFX e senha originais", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = criarContextoDeTeste();

  const cifrado = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);
  const decifrado = descriptografarCertificado(provedor, contexto, cifrado);

  assert.ok(decifrado.pfx.equals(PFX_FICTICIO));
  assert.equal(decifrado.senha, SENHA_FICTICIA);
});

// 5. Duas criptografias do mesmo conteudo geram resultados diferentes.
test("5. duas cifragens do mesmo PFX/senha produzem DEK, IVs e textos cifrados diferentes", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = criarContextoDeTeste();

  const primeira = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);
  const segunda = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);

  assert.notEqual(primeira.dekCriptografada, segunda.dekCriptografada);
  assert.notEqual(primeira.pfxCriptografado, segunda.pfxCriptografado);
  assert.notEqual(primeira.senhaCriptografada, segunda.senhaCriptografada);
  assert.notEqual(primeira.pfxIv, segunda.pfxIv);
  assert.notEqual(primeira.senhaIv, segunda.senhaIv);
  assert.notEqual(primeira.dekIv, segunda.dekIv);
});

// 6. Detectar adulteracao do PFX criptografado.
test("6. adulterar pfxCriptografado faz a descriptografia falhar com FalhaAutenticacaoError", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = criarContextoDeTeste();
  const cifrado = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);

  const adulterado: CertificadoCriptografado = {
    ...cifrado,
    pfxCriptografado: adulterarBase64(cifrado.pfxCriptografado),
  };

  assert.throws(() => descriptografarCertificado(provedor, contexto, adulterado), FalhaAutenticacaoError);
});

// 7. Detectar adulteracao da senha criptografada.
test("7. adulterar senhaCriptografada faz a descriptografia falhar com FalhaAutenticacaoError", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = criarContextoDeTeste();
  const cifrado = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);

  const adulterado: CertificadoCriptografado = {
    ...cifrado,
    senhaCriptografada: adulterarBase64(cifrado.senhaCriptografada),
  };

  assert.throws(() => descriptografarCertificado(provedor, contexto, adulterado), FalhaAutenticacaoError);
});

// 8. Detectar adulteracao da DEK criptografada.
test("8. adulterar dekCriptografada faz a descriptografia falhar com FalhaAutenticacaoError", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = criarContextoDeTeste();
  const cifrado = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);

  const adulterado: CertificadoCriptografado = {
    ...cifrado,
    dekCriptografada: adulterarBase64(cifrado.dekCriptografada),
  };

  assert.throws(() => descriptografarCertificado(provedor, contexto, adulterado), FalhaAutenticacaoError);
});

// 9. Rejeitar KEK de tamanho invalido.
test("9. criarProvedorKekComChaveUnica rejeita uma chave de tamanho invalido", () => {
  assert.throws(() => criarProvedorKekComChaveUnica(randomBytes(20)), KekInvalidaError);
});

// 10. Rejeitar versao de KEK inexistente.
test("10. descriptografarCertificado falha quando a versao da KEK registrada nao esta disponivel", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = criarContextoDeTeste();
  const cifrado = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);

  const comVersaoInexistente: CertificadoCriptografado = { ...cifrado, versaoKek: 999 };

  assert.throws(
    () => descriptografarCertificado(provedor, contexto, comVersaoInexistente),
    KekVersaoIndisponivelError,
  );
});

// 11. Rejeitar dados incompletos ou malformados.
test("11. descriptografarCertificado rejeita campos ausentes ou malformados", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = criarContextoDeTeste();
  const cifrado = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);

  const semCampo: CertificadoCriptografado = { ...cifrado, pfxIv: "" };
  assert.throws(
    () => descriptografarCertificado(provedor, contexto, semCampo),
    DadosCriptografadosInvalidosError,
  );

  const ivTruncado: CertificadoCriptografado = {
    ...cifrado,
    senhaIv: Buffer.from(cifrado.senhaIv, "base64").subarray(0, 4).toString("base64"),
  };
  assert.throws(
    () => descriptografarCertificado(provedor, contexto, ivTruncado),
    DadosCriptografadosInvalidosError,
  );
});

// 12. Confirmar que nenhuma informacao sensivel e exposta nas mensagens de erro.
test("12. mensagens de erro nao expoem PFX, senha, DEK nem KEK ficticios usados no teste", () => {
  const provedor = criarProvedorDeTeste();
  const contexto = criarContextoDeTeste();
  const cifrado = criptografarCertificado(provedor, contexto, PFX_FICTICIO, SENHA_FICTICIA);
  const adulterado: CertificadoCriptografado = {
    ...cifrado,
    pfxCriptografado: adulterarBase64(cifrado.pfxCriptografado),
  };

  const valoresSensiveis = [
    PFX_FICTICIO.toString("base64"),
    SENHA_FICTICIA,
    cifrado.dekCriptografada,
    cifrado.pfxCriptografado,
    cifrado.senhaCriptografada,
  ];

  try {
    descriptografarCertificado(provedor, contexto, adulterado);
    assert.fail("deveria ter lancado FalhaAutenticacaoError");
  } catch (erro) {
    assert.ok(erro instanceof FalhaAutenticacaoError);
    const mensagem = (erro as Error).message;
    for (const valor of valoresSensiveis) {
      assert.ok(!mensagem.includes(valor), `mensagem de erro nao deve conter: ${valor}`);
    }
  }
});

// 13 (Etapa 3, secao 9). AAD: um texto cifrado valido trocado entre registros deve ser detectado.
test("13. descriptografar com um contexto (certificadoId) diferente do usado na cifragem falha", () => {
  const provedor = criarProvedorDeTeste();
  const contextoA = criarContextoDeTeste();
  const contextoB = criarContextoDeTeste();
  const cifrado = criptografarCertificado(provedor, contextoA, PFX_FICTICIO, SENHA_FICTICIA);

  assert.throws(() => descriptografarCertificado(provedor, contextoB, cifrado), FalhaAutenticacaoError);
});

test("13. descriptografar com ambiente diferente do usado na cifragem falha (mesmo certificadoId)", () => {
  const provedor = criarProvedorDeTeste();
  const base = criarContextoDeTeste({ ambiente: "homologacao" });
  const cifrado = criptografarCertificado(provedor, base, PFX_FICTICIO, SENHA_FICTICIA);

  const comOutroAmbiente: ContextoCertificado = { ...base, ambiente: "producao" };
  assert.throws(() => descriptografarCertificado(provedor, comOutroAmbiente, cifrado), FalhaAutenticacaoError);
});

test("13. trocar o pfxCriptografado de um certificado valido para outro (mesma KEK) e detectado pela AAD", () => {
  const provedor = criarProvedorDeTeste();
  const contextoA = criarContextoDeTeste();
  const contextoB = criarContextoDeTeste();

  const cifradoA = criptografarCertificado(provedor, contextoA, PFX_FICTICIO, SENHA_FICTICIA);
  const cifradoB = criptografarCertificado(provedor, contextoB, PFX_FICTICIO, SENHA_FICTICIA);

  // Um atacante (ou um bug de persistencia) grava o pfxCriptografado do registro A no registro B.
  const bComPfxDeA: CertificadoCriptografado = { ...cifradoB, pfxCriptografado: cifradoA.pfxCriptografado };

  assert.throws(() => descriptografarCertificado(provedor, contextoB, bComPfxDeA), FalhaAutenticacaoError);
});

function adulterarBase64(valorBase64: string): string {
  const bytes = Buffer.from(valorBase64, "base64");
  bytes[0] = bytes[0] ^ 0xff;
  return bytes.toString("base64");
}
