/**
 * Assinatura digital XML-DSig da NFC-e, Etapa 4 do PLANO_DE_EXECUCAO.md.
 *
 * Parametros confirmados por leitura literal do MOC 7.0 (LEVANTAMENTO_TECNICO.md, secao 4):
 * Enveloped XML-DSig, canonicalizacao C14N plana (NAO exclusiva), SignatureMethod=rsa-sha1,
 * DigestMethod=sha1, EndCertOnly (so o certificado do usuario, sem cadeia).
 */
import { SignedXml } from "xml-crypto";

export interface AssinarNFCeParams {
  xml: string;
  idInfNFe: string; // valor do atributo Id em <infNFe Id="...">
  privateKeyPem: string;
  certificatePem: string;
}

const C14N_PLANO = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const RSA_SHA1 = "http://www.w3.org/2000/09/xmldsig#rsa-sha1";
const SHA1 = "http://www.w3.org/2000/09/xmldsig#sha1";
const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";

export function assinarNFCe(params: AssinarNFCeParams): string {
  const sig = new SignedXml({
    privateKey: params.privateKeyPem,
    publicCert: params.certificatePem,
    signatureAlgorithm: RSA_SHA1,
    canonicalizationAlgorithm: C14N_PLANO,
    // EndCertOnly: so o certificado do usuario no KeyInfo, sem cadeia.
    getKeyInfoContent: (args) => SignedXml.getKeyInfoContent(args ?? {}),
  });

  sig.addReference({
    xpath: `//*[local-name(.)='infNFe']`,
    uri: `#${params.idInfNFe}`,
    digestAlgorithm: SHA1,
    transforms: [ENVELOPED, C14N_PLANO],
  });

  sig.computeSignature(params.xml, {
    location: { reference: `//*[local-name(.)='infNFe']`, action: "after" },
  });

  return sig.getSignedXml();
}
