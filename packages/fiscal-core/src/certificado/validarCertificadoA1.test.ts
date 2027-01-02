import { test } from "node:test";
import assert from "node:assert/strict";
import forge from "node-forge";
import {
  validarCertificadoA1,
} from "./validarCertificadoA1.js";
import {
  CertificadoForaDaValidadeError,
  CertificadoSemCapacidadeAssinaturaError,
  CnpjCertificadoAmbiguoError,
  CnpjCertificadoIncompativelError,
  CnpjNaoIdentificadoNoCertificadoError,
  PfxInvalidoError,
  SenhaCertificadoIncorretaError,
} from "./erros.js";

const SENHA_CORRETA = "senha-ficticia-correta-123";
const CNPJ_FICTICIO = "12345678000199";

interface OpcoesCertFicticio {
  /** undefined = nao incluir CN; string = incluir com esse valor. Default: convencao "Razao:CNPJ". */
  cn?: string | null;
  /** undefined = nao incluir o atributo serialNumber (OID 2.5.4.5); string = incluir com esse valor. */
  serialNumberSubject?: string | null;
  diasValidadeRestantes?: number;
  diasValidadeJaExpirada?: boolean;
  comKeyUsage?: boolean;
  digitalSignature?: boolean;
}

/** Gera, inteiramente em memoria e com node-forge, um PFX ficticio autoassinado para teste. */
function gerarPfxFicticio(opcoes: OpcoesCertFicticio = {}): Buffer {
  const {
    cn = `EMPRESA FICTICIA LTDA:${CNPJ_FICTICIO}`,
    serialNumberSubject = null,
    diasValidadeRestantes = 365,
    diasValidadeJaExpirada = false,
    comKeyUsage = true,
    digitalSignature = true,
  } = opcoes;

  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";

  if (diasValidadeJaExpirada) {
    cert.validity.notBefore = new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1000);
    cert.validity.notAfter = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);
  } else {
    cert.validity.notBefore = new Date(Date.now() - 24 * 60 * 60 * 1000);
    cert.validity.notAfter = new Date(Date.now() + diasValidadeRestantes * 24 * 60 * 60 * 1000);
  }

  const attrs: Array<Record<string, unknown>> = [];
  if (cn !== null) {
    attrs.push({ name: "commonName", value: cn });
  }
  if (serialNumberSubject !== null) {
    attrs.push({ type: "2.5.4.5", value: serialNumberSubject });
  }
  cert.setSubject(attrs);
  cert.setIssuer(attrs.length > 0 ? attrs : [{ name: "commonName", value: "AC FICTICIA DE TESTE" }]);

  const extensions = [{ name: "basicConstraints", cA: false }] as Array<Record<string, unknown>>;
  if (comKeyUsage) {
    extensions.push({
      name: "keyUsage",
      digitalSignature,
      nonRepudiation: true,
      keyEncipherment: false,
    });
  }
  cert.setExtensions(extensions);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], SENHA_CORRETA, { algorithm: "3des" });
  const pfxDer = forge.asn1.toDer(p12Asn1).getBytes();
  return Buffer.from(pfxDer, "binary");
}

test("certificado ficticio valido e o CNPJ/validade/fingerprint correspondem ao esperado", () => {
  const pfx = gerarPfxFicticio();
  const resultado = validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });

  assert.equal(resultado.cnpj, CNPJ_FICTICIO);
  assert.match(resultado.fingerprint, /^[0-9a-f]{64}$/);
  assert.ok(resultado.validadeInicio < resultado.validadeFim);
  assert.equal(resultado.avisoUsoAdequado, undefined);
});

test("senha incorreta lanca SenhaCertificadoIncorretaError sem expor a senha correta", () => {
  const pfx = gerarPfxFicticio();
  try {
    validarCertificadoA1(pfx, "senha-errada-qualquer", { cnpjEsperado: CNPJ_FICTICIO });
    assert.fail("deveria ter lancado SenhaCertificadoIncorretaError");
  } catch (erro) {
    assert.ok(erro instanceof SenhaCertificadoIncorretaError);
    assert.ok(!(erro as Error).message.includes(SENHA_CORRETA));
  }
});

test("PFX invalido (bytes aleatorios) lanca PfxInvalidoError", () => {
  const lixo = Buffer.from("isto definitivamente nao e um PFX valido", "utf8");
  assert.throws(
    () => validarCertificadoA1(lixo, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO }),
    PfxInvalidoError,
  );
});

test("certificado expirado lanca CertificadoForaDaValidadeError", () => {
  const pfx = gerarPfxFicticio({ diasValidadeJaExpirada: true });
  assert.throws(
    () => validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO }),
    CertificadoForaDaValidadeError,
  );
});

test("CNPJ incompativel com o estabelecimento lanca CnpjCertificadoIncompativelError", () => {
  const pfx = gerarPfxFicticio();
  assert.throws(
    () => validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: "99999999000188" }),
    CnpjCertificadoIncompativelError,
  );
});

test("CN sem a convencao ':CNPJ' lanca CnpjNaoIdentificadoNoCertificadoError (nao adivinha formato)", () => {
  const pfx = gerarPfxFicticio({ cn: "EMPRESA SEM CNPJ NO SUBJECT CN" });
  assert.throws(
    () => validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO }),
    CnpjNaoIdentificadoNoCertificadoError,
  );
});

test("fingerprint e deterministico para o mesmo certificado e muda para um certificado diferente", () => {
  const pfx = gerarPfxFicticio();
  const r1 = validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });
  const r2 = validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });
  assert.equal(r1.fingerprint, r2.fingerprint);

  const outroPfx = gerarPfxFicticio();
  const r3 = validarCertificadoA1(outroPfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });
  assert.notEqual(r1.fingerprint, r3.fingerprint);
});

test("certificado sem a extensao keyUsage gera aviso informativo, mas nao bloqueia o cadastro", () => {
  const semExtensao = gerarPfxFicticio({ comKeyUsage: false });
  const resultadoSemExtensao = validarCertificadoA1(semExtensao, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });
  assert.match(resultadoSemExtensao.avisoUsoAdequado ?? "", /keyUsage/);
});

test("certificado com keyUsage presente negando digitalSignature lanca CertificadoSemCapacidadeAssinaturaError (bloqueio, nao aviso)", () => {
  const semAssinatura = gerarPfxFicticio({ digitalSignature: false });
  assert.throws(
    () => validarCertificadoA1(semAssinatura, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO }),
    CertificadoSemCapacidadeAssinaturaError,
  );
});

test("identificacao do CNPJ - CN com a convencao, sem serialNumber no Subject: aceita pelo CN", () => {
  const pfx = gerarPfxFicticio({ cn: `RAZAO SOCIAL FICTICIA:${CNPJ_FICTICIO}`, serialNumberSubject: null });
  const resultado = validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });
  assert.equal(resultado.cnpj, CNPJ_FICTICIO);
});

test("identificacao do CNPJ - serialNumber do Subject presente, CN sem a convencao: aceita pelo serialNumber", () => {
  const pfx = gerarPfxFicticio({ cn: "EMPRESA SEM CONVENCAO NO CN", serialNumberSubject: CNPJ_FICTICIO });
  const resultado = validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });
  assert.equal(resultado.cnpj, CNPJ_FICTICIO);
});

test("identificacao do CNPJ - CN ausente, apenas serialNumber do Subject presente: aceita pelo serialNumber", () => {
  const pfx = gerarPfxFicticio({ cn: null, serialNumberSubject: CNPJ_FICTICIO });
  const resultado = validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });
  assert.equal(resultado.cnpj, CNPJ_FICTICIO);
});

test("identificacao do CNPJ - CN e serialNumber do Subject presentes e concordando: aceita", () => {
  const pfx = gerarPfxFicticio({
    cn: `RAZAO SOCIAL FICTICIA:${CNPJ_FICTICIO}`,
    serialNumberSubject: CNPJ_FICTICIO,
  });
  const resultado = validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO });
  assert.equal(resultado.cnpj, CNPJ_FICTICIO);
});

test("identificacao do CNPJ - CN e serialNumber do Subject discordando: lanca CnpjCertificadoAmbiguoError", () => {
  const outroCnpj = "99999999000188";
  const pfx = gerarPfxFicticio({
    cn: `RAZAO SOCIAL FICTICIA:${CNPJ_FICTICIO}`,
    serialNumberSubject: outroCnpj,
  });
  assert.throws(
    () => validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO }),
    CnpjCertificadoAmbiguoError,
  );
});

test("identificacao do CNPJ - nem CN nem serialNumber do Subject presentes: lanca CnpjNaoIdentificadoNoCertificadoError", () => {
  const pfx = gerarPfxFicticio({ cn: null, serialNumberSubject: null });
  assert.throws(
    () => validarCertificadoA1(pfx, SENHA_CORRETA, { cnpjEsperado: CNPJ_FICTICIO }),
    CnpjNaoIdentificadoNoCertificadoError,
  );
});

test("mensagens de erro nao expoem a senha correta nem bytes do PFX", () => {
  const pfx = gerarPfxFicticio();
  const erros: string[] = [];
  for (const [senha, cnpj] of [
    ["senha-errada", CNPJ_FICTICIO],
    [SENHA_CORRETA, "00000000000000"],
  ] as const) {
    try {
      validarCertificadoA1(pfx, senha, { cnpjEsperado: cnpj });
    } catch (erro) {
      erros.push((erro as Error).message);
    }
  }
  for (const mensagem of erros) {
    assert.ok(!mensagem.includes(SENHA_CORRETA));
    assert.ok(!mensagem.includes(pfx.toString("base64")));
  }
});
