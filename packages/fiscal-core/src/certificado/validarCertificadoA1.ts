/**
 * Validacao de certificado digital A1 (PFX/PKCS#12), Etapa 3 secao 3. Reutiliza node-forge
 * (ja usado em signing/certificado.ts, decisao no 4 do LEVANTAMENTO_TECNICO.md secao 12.3)
 * apenas para extracao/leitura - nenhuma nova biblioteca de criptografia foi adicionada.
 *
 * CNPJ no certificado (Etapa 3.1, revisao do item "Importante sobre o CNPJ" da Etapa 3):
 * duas fontes independentes sao aceitas, cada uma por um motivo concreto - nenhuma
 * heuristica por tentativa/erro ou por nome de empresa e usada:
 *
 *  1) Subject CN no formato "<Razao Social>:<CNPJ de 14 digitos>" - convencao de mercado
 *     amplamente adotada pelas bibliotecas de emissao de NF-e/NFC-e brasileiras (mantida
 *     da Etapa 3).
 *  2) Subject serialNumber, atributo padrao X.501 de OID 2.5.4.5 (RFC 5280 - nao e uma
 *     extensao especifica da ICP-Brasil, e um atributo generico do Subject DN que
 *     qualquer biblioteca ASN.1 le da mesma forma). Verificado empiricamente neste
 *     projeto que node-forge le esse atributo via
 *     `cert.subject.getField({ type: "2.5.4.5" })` (getField("serialNumber") NAO
 *     funciona - o forge nao mapeia esse OID a um shortName conhecido).
 *
 * Quando as duas fontes estao presentes, elas precisam concordar (senao o certificado e
 * recusado como ambiguo). Quando so uma esta presente, essa e usada. Quando nenhuma esta
 * presente ou nenhuma produz um CNPJ de 14 digitos, o certificado e recusado.
 *
 * Alternativa tecnica NAO implementada (conforme pedido na Etapa 3.1): a extensao
 * SubjectAlternativeName com `otherName` contendo dados estruturados de PF/PJ e um recurso
 * especifico da ICP-Brasil (OID comumente citado como 2.16.76.1.3.3 para PJ), mas o layout
 * exato de bytes desse campo (como os dados internos - CNPJ, razao social, data de
 * nascimento do responsavel - sao codificados dentro do OCTET STRING do otherName) nao e
 * algo que este projeto tem conhecimento verificado e confiavel para decodificar. Implementar
 * a decodificacao a partir de memoria incerta arriscaria um parsing silenciosamente errado -
 * pior do que nao implementar. Se uma fonte normativa confiavel (ex.: o Manual de Identidade
 * Visual / Politica de Certificados da ICP-Brasil, ou uma biblioteca especializada ja usada
 * por terceiros de forma auditada) for localizada futuramente, esta extensao pode ser
 * adicionada como uma TERCEIRA fonte de verificacao cruzada.
 *
 * Regra de negocio ja decidida (mantida aqui): cada estabelecimento usa seu proprio
 * certificado - o CNPJ do certificado precisa bater EXATAMENTE (sem prefixo de matriz/filial)
 * com o CNPJ do estabelecimento. Nao ha compartilhamento entre estabelecimentos nesta etapa.
 */
import forge from "node-forge";
import { createHash } from "node:crypto";
import {
  CertificadoForaDaValidadeError,
  CertificadoSemCapacidadeAssinaturaError,
  CnpjCertificadoAmbiguoError,
  CnpjCertificadoIncompativelError,
  CnpjNaoIdentificadoNoCertificadoError,
  PfxInvalidoError,
  SenhaCertificadoIncorretaError,
} from "./erros.js";

export interface ResultadoValidacaoCertificadoA1 {
  /** SHA-256 (hex, 64 caracteres minusculos) do certificado X.509 em DER - identifica o certificado. */
  fingerprint: string;
  /** CNPJ (14 digitos) extraido do certificado. */
  cnpj: string;
  validadeInicio: Date;
  validadeFim: Date;
  /** Preenchido quando a extensao keyUsage nao confirma aptidao para assinatura - nao bloqueia o cadastro. */
  avisoUsoAdequado?: string;
}

export interface OpcoesValidacaoCertificadoA1 {
  /** CNPJ do estabelecimento autorizado a usar este certificado (qualquer formatacao - so digitos sao comparados). */
  cnpjEsperado: string;
  /** Data usada para checar o periodo de validade. Default: agora. */
  dataReferencia?: Date;
}

function normalizarCnpj(cnpj: string): string {
  return cnpj.replace(/\D/g, "");
}

function extrairCnpjDoCn(cn: string): string | null {
  const correspondencia = /:(\d{14})$/.exec(cn.trim());
  return correspondencia ? correspondencia[1] : null;
}

function extrairCnpjDoSerialNumber(cert: forge.pki.Certificate): string | null {
  const atributo = cert.subject.getField({ type: "2.5.4.5" }) as { value?: string } | null;
  const valor = atributo?.value?.replace(/\D/g, "") ?? "";
  return valor.length === 14 ? valor : null;
}

export function validarCertificadoA1(
  pfx: Buffer,
  senha: string,
  opcoes: OpcoesValidacaoCertificadoA1,
): ResultadoValidacaoCertificadoA1 {
  const cnpjEsperado = normalizarCnpj(opcoes.cnpjEsperado);
  const dataReferencia = opcoes.dataReferencia ?? new Date();

  let asn1;
  try {
    asn1 = forge.asn1.fromDer(pfx.toString("binary"));
  } catch {
    throw new PfxInvalidoError("o arquivo nao e um PFX/PKCS#12 valido (estrutura ASN.1 ilegivel).");
  }

  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, senha);
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : "";
    if (/mac could not be verified|invalid password/i.test(mensagem)) {
      throw new SenhaCertificadoIncorretaError();
    }
    throw new PfxInvalidoError("nao foi possivel abrir a estrutura PKCS#12 (dado corrompido ou malformado).");
  }

  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const certBag = certBags[forge.pki.oids.certBag]?.[0];
  const keyBag = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0];

  if (!certBag?.cert) {
    throw new PfxInvalidoError("nao foi possivel extrair o certificado do PFX.");
  }
  if (!keyBag?.key) {
    throw new PfxInvalidoError("nao foi possivel extrair a chave privada do PFX.");
  }

  const cert = certBag.cert;

  if (dataReferencia < cert.validity.notBefore || dataReferencia > cert.validity.notAfter) {
    throw new CertificadoForaDaValidadeError(cert.validity.notBefore, cert.validity.notAfter, dataReferencia);
  }

  const cn = cert.subject.getField("CN")?.value ?? "";
  const cnpjDoCn = extrairCnpjDoCn(cn);
  const cnpjDoSerialNumber = extrairCnpjDoSerialNumber(cert);

  let cnpjDoCertificado: string;
  if (cnpjDoCn && cnpjDoSerialNumber) {
    if (cnpjDoCn !== cnpjDoSerialNumber) {
      throw new CnpjCertificadoAmbiguoError(cnpjDoCn, cnpjDoSerialNumber);
    }
    cnpjDoCertificado = cnpjDoCn;
  } else if (cnpjDoCn || cnpjDoSerialNumber) {
    cnpjDoCertificado = (cnpjDoCn ?? cnpjDoSerialNumber) as string;
  } else {
    throw new CnpjNaoIdentificadoNoCertificadoError();
  }

  if (cnpjDoCertificado !== cnpjEsperado) {
    throw new CnpjCertificadoIncompativelError();
  }

  // keyUsage: apenas uma negacao EXPLICITA de digitalSignature bloqueia o cadastro - a propria
  // AC declarou, via extensao presente, que a chave nao serve para assinatura (requisito
  // tecnico obrigatorio: a assinatura XML da NFC-e exige uma chave apta a assinatura digital).
  // A AUSENCIA da extensao e apenas informativa: keyUsage e uma extensao frequentemente nao
  // critica e varias ACs emitem certificados e-CNPJ validos sem declara-la explicitamente -
  // tratar a ausencia como bloqueio seria inventar um requisito nao confirmado normativamente
  // (documentado como pendencia no relatorio desta etapa, nao uma regra definitiva).
  let avisoUsoAdequado: string | undefined;
  const keyUsage = cert.getExtension("keyUsage") as { digitalSignature?: boolean } | null;
  if (keyUsage && keyUsage.digitalSignature !== true) {
    throw new CertificadoSemCapacidadeAssinaturaError();
  } else if (!keyUsage) {
    avisoUsoAdequado =
      "O certificado nao declara a extensao keyUsage - nao foi possivel confirmar automaticamente " +
      "que e adequado para assinatura de documentos fiscais.";
  }

  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  const fingerprint = createHash("sha256").update(Buffer.from(der, "binary")).digest("hex");

  return {
    fingerprint,
    cnpj: cnpjDoCertificado,
    validadeInicio: cert.validity.notBefore,
    validadeFim: cert.validity.notAfter,
    avisoUsoAdequado,
  };
}
