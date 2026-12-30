/**
 * Extracao de chave privada e certificado a partir de um arquivo PFX/P12.
 * Usa node-forge (decisao nº 4, LEVANTAMENTO_TECNICO.md secao 12.3) - uso restrito
 * exatamente a esta funcao (extracao de chave/certificado), conforme recomendado.
 */
import forge from "node-forge";
import { readFileSync } from "node:fs";

export interface ChaveECertificadoPem {
  privateKeyPem: string;
  certificatePem: string;
}

export function extrairChaveECertificadoDePfx(
  caminhoPfx: string,
  senha: string,
): ChaveECertificadoPem {
  const pfxBuffer = readFileSync(caminhoPfx);
  const pfxB64 = pfxBuffer.toString("binary");
  const asn1 = forge.asn1.fromDer(pfxB64);
  const p12 = forge.pkcs12.pkcs12FromAsn1(asn1, senha);

  const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });

  const keyBag = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0];
  const certBag = certBags[forge.pki.oids.certBag]?.[0];

  if (!keyBag || !keyBag.key) {
    throw new Error("Nao foi possivel extrair a chave privada do PFX.");
  }
  if (!certBag || !certBag.cert) {
    throw new Error("Nao foi possivel extrair o certificado do PFX.");
  }

  const privateKeyPem = forge.pki.privateKeyToPem(keyBag.key);
  const certificatePem = forge.pki.certificateToPem(certBag.cert);

  return { privateKeyPem, certificatePem };
}

/** Remove cabecalho/rodape PEM e quebras de linha - formato exigido no X509Certificate do KeyInfo (DER em base64 "puro"). */
export function certificadoPemParaBase64Puro(certificatePem: string): string {
  return certificatePem
    .replace(/-----BEGIN CERTIFICATE-----/, "")
    .replace(/-----END CERTIFICATE-----/, "")
    .replace(/\r?\n/g, "")
    .trim();
}
