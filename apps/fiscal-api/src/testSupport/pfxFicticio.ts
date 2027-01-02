/**
 * Gera, inteiramente em memoria com node-forge, um PFX ficticio autoassinado para testes dos
 * servicos de certificado - nunca um certificado real. Mesma tecnica usada em
 * packages/fiscal-core/src/certificado/validarCertificadoA1.test.ts.
 */
import forge from "node-forge";

export const SENHA_PFX_FICTICIO = "senha-ficticia-correta-123";

export interface OpcoesPfxFicticio {
  cnpj: string;
  razaoSocial?: string;
  diasValidadeRestantes?: number;
}

export function gerarPfxFicticio(opcoes: OpcoesPfxFicticio): Buffer {
  const { cnpj, razaoSocial = "EMPRESA FICTICIA DE TESTE LTDA", diasValidadeRestantes = 365 } = opcoes;

  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 24 * 60 * 60 * 1000);
  cert.validity.notAfter = new Date(Date.now() + diasValidadeRestantes * 24 * 60 * 60 * 1000);

  const attrs = [{ name: "commonName", value: `${razaoSocial}:${cnpj}` }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: "basicConstraints", cA: false },
    { name: "keyUsage", digitalSignature: true, nonRepudiation: true, keyEncipherment: false },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], SENHA_PFX_FICTICIO, { algorithm: "3des" });
  const pfxDer = forge.asn1.toDer(p12Asn1).getBytes();
  return Buffer.from(pfxDer, "binary");
}
