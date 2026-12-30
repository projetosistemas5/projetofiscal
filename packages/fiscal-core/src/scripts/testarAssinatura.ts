/**
 * Script da Etapa 4 (PLANO_DE_EXECUCAO.md): assina o XML ficticio gerado na Etapa 3
 * com um certificado de TESTE (autoassinado, nunca real) e valida o resultado por
 * dois caminhos independentes:
 *   1) xml-crypto.checkSignature() - valida referencia (digest) + assinatura.
 *   2) crypto nativo do Node (RSA-SHA1) sobre o SignedInfo/SignatureValue extraidos
 *      do XML assinado - segunda implementacao, independente do caminho de validacao
 *      interno do xml-crypto.
 *
 * NAO usa nem solicita certificado real de cliente - ver tests/fixtures/certificado-teste/README.md.
 *
 * ACHADO DE SEGURANCA NOVO (descoberto nesta implementacao, NAO estava no LEVANTAMENTO_TECNICO.md):
 * xml-crypto depende transitivamente de @xmldom/xmldom, que tem 17 advisories abertos no OSV
 * mesmo na versao mais recente (0.9.12) - injecao via serializacao (DOCTYPE/comentario/PI/CDATA/
 * nome de elemento/atributo) e ReDoS/DoS por recursao/quadratic parsing. Nenhuma versao corrigida
 * disponivel. Por isso este script NUNCA importa @xmldom/xmldom diretamente (loadSignature aceita
 * string) - mas xml-crypto usa essa dependencia internamente de qualquer forma ao processar
 * computeSignature/checkSignature. Risco neste teste local e baixo (XML gerado por nos mesmos,
 * sem DOCTYPE, sem conteudo de terceiros), mas deve ser registrado como achado pendente no
 * LEVANTAMENTO_TECNICO.md antes de usar xml-crypto para validar XML recebido de fontes externas.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createVerify } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SignedXml } from "xml-crypto";
import { extrairChaveECertificadoDePfx } from "../signing/certificado.js";
import { assinarNFCe } from "../signing/signNFCe.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const raizProjeto = resolve(__dirname, "../../../..");
const xmlOrigem = resolve(raizProjeto, "tests/fixtures/xml-exemplos/nfce-exemplo.xml");
const xmlDestino = resolve(raizProjeto, "tests/fixtures/xml-exemplos/nfce-exemplo-assinado.xml");
const pfxCaminho = resolve(raizProjeto, "tests/fixtures/certificado-teste/certificado-teste.pfx");
const PFX_SENHA = "teste1234";

function obterIdInfNFe(xml: string): string {
  const match = xml.match(/<infNFe[^>]*\sId="([^"]+)"/);
  if (!match) throw new Error("Nao foi possivel localizar o atributo Id de <infNFe>.");
  return match[1];
}

function main() {
  console.log("[Etapa 4] Lendo XML ficticio gerado na Etapa 3...");
  const xmlOriginal = readFileSync(xmlOrigem, "utf-8");
  const idInfNFe = obterIdInfNFe(xmlOriginal);
  console.log("Id do infNFe:", idInfNFe);

  console.log("[Etapa 4] Extraindo chave/certificado do PFX de TESTE (node-forge)...");
  const { privateKeyPem, certificatePem } = extrairChaveECertificadoDePfx(pfxCaminho, PFX_SENHA);
  console.log("Extracao via node-forge: OK");

  console.log("[Etapa 4] Assinando XML (xml-crypto, C14N plano + RSA-SHA1 + SHA-1)...");
  const xmlAssinado = assinarNFCe({
    xml: xmlOriginal,
    idInfNFe,
    privateKeyPem,
    certificatePem,
  });
  writeFileSync(xmlDestino, xmlAssinado, "utf-8");
  console.log("Arquivo assinado gravado em:", xmlDestino);

  // --- Verificacao 1: xml-crypto.checkSignature() ---
  console.log("\n[Etapa 4] Verificacao 1/2 - xml-crypto.checkSignature()...");
  let verificacao1Ok = false;
  let verificacao1Erro: string | null = null;
  try {
    const verificador = new SignedXml({
      publicCert: certificatePem,
    });
    // loadSignature aceita string diretamente - evitamos instanciar um DOM parser
    // (@xmldom/xmldom) no nosso proprio codigo; ver nota sobre achado de seguranca abaixo.
    verificador.loadSignature(extrairTrechoSignature(xmlAssinado));
    verificacao1Ok = verificador.checkSignature(xmlAssinado);
  } catch (e) {
    verificacao1Erro = (e as Error).message;
  }
  console.log(verificacao1Ok ? "RESULTADO: assinatura VALIDA (xml-crypto)" : `RESULTADO: assinatura INVALIDA ou erro (xml-crypto) - ${verificacao1Erro ?? "checkSignature() retornou false"}`);

  // --- Verificacao 2: crypto nativo do Node, segunda implementacao independente ---
  console.log("\n[Etapa 4] Verificacao 2/2 - crypto nativo (RSA-SHA1) sobre SignedInfo/SignatureValue...");
  let verificacao2Ok = false;
  let verificacao2Erro: string | null = null;
  try {
    verificacao2Ok = verificarAssinaturaComCryptoNativo(xmlAssinado, certificatePem);
  } catch (e) {
    verificacao2Erro = (e as Error).message;
  }
  console.log(verificacao2Ok ? "RESULTADO: assinatura VALIDA (crypto nativo)" : `RESULTADO: assinatura INVALIDA ou erro (crypto nativo) - ${verificacao2Erro ?? "verify() retornou false"}`);

  console.log("\n[Etapa 4] Resumo:");
  console.log("- Verificacao 1 (xml-crypto):", verificacao1Ok ? "APROVADA" : "REPROVADA");
  console.log("- Verificacao 2 (crypto nativo):", verificacao2Ok ? "APROVADA" : "REPROVADA");
  console.log(
    "- Validador externo independente (ex.: validador de referencia de homologacao/ENCAT): NAO EXECUTADO nesta rodada - pendencia registrada (secao 12.5 do LEVANTAMENTO_TECNICO.md exige esse teste antes de assinar XML real de cliente; aqui foram usadas duas implementacoes de verificacao distintas, nao um validador externo de terceiros).",
  );

  if (!verificacao1Ok || !verificacao2Ok) {
    process.exitCode = 1;
  }
}

function extrairTrechoSignature(xmlAssinado: string): string {
  const match = xmlAssinado.match(/<Signature[\s\S]*?<\/Signature>/);
  if (!match) throw new Error("Elemento Signature nao encontrado no XML assinado.");
  return match[0];
}

function verificarAssinaturaComCryptoNativo(xmlAssinado: string, certificatePem: string): boolean {
  const signedInfoMatch = xmlAssinado.match(/<SignedInfo[^>]*>[\s\S]*?<\/SignedInfo>/);
  const signatureValueMatch = xmlAssinado.match(/<SignatureValue>([\s\S]*?)<\/SignatureValue>/);
  if (!signedInfoMatch || !signatureValueMatch) {
    throw new Error("Nao foi possivel localizar SignedInfo/SignatureValue no XML assinado.");
  }

  // Canonical XML (C14N) exige duas normalizacoes que o SignedInfo, tal como persistido
  // no documento final, ainda nao tem isoladamente:
  // 1) "no empty tags": toda tag vazia self-closing (<X .../>) vira um par abertura/fechamento
  //    (<X ...></X>) - regra do C14N 1.0, nao do XML em si.
  // 2) o namespace "ds" (http://www.w3.org/2000/09/xmldsig#) e herdado do elemento <Signature>
  //    pai no documento, mas precisa ficar explicito quando o SignedInfo e canonicalizado
  //    isoladamente (fora do contexto do documento completo).
  const semTagsVazias = signedInfoMatch[0].replace(
    /<([A-Za-z0-9:]+)((?:\s+[^<>]*?)?)\s*\/>/g,
    (_m, tag, attrs) => `<${tag}${attrs}></${tag}>`,
  );
  const signedInfoCanonico = semTagsVazias.replace(
    "<SignedInfo>",
    '<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#">',
  );
  const signatureValueB64 = signatureValueMatch[1].trim();

  const verify = createVerify("RSA-SHA1");
  verify.update(signedInfoCanonico, "utf-8");
  verify.end();
  return verify.verify(certificatePem, signatureValueB64, "base64");
}

main();
