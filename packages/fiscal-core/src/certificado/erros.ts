/**
 * Erros da validacao de certificado A1 (Etapa 3, secao 3). Mensagens nunca incluem o PFX,
 * a senha ou a chave privada - apenas o motivo estrutural/de negocio da rejeicao.
 */

export class PfxInvalidoError extends Error {
  constructor(motivo: string) {
    super(`PFX invalido: ${motivo}`);
    this.name = "PfxInvalidoError";
  }
}

export class SenhaCertificadoIncorretaError extends Error {
  constructor() {
    super("Senha do certificado incorreta (a MAC do PKCS#12 nao pode ser verificada com a senha informada).");
    this.name = "SenhaCertificadoIncorretaError";
  }
}

export class CertificadoForaDaValidadeError extends Error {
  constructor(notBefore: Date, notAfter: Date, dataReferencia: Date) {
    super(
      `Certificado fora do periodo de validade: valido de ${notBefore.toISOString()} ate ` +
        `${notAfter.toISOString()}, data de referencia ${dataReferencia.toISOString()}.`,
    );
    this.name = "CertificadoForaDaValidadeError";
  }
}

export class CnpjNaoIdentificadoNoCertificadoError extends Error {
  constructor() {
    super(
      "Nao foi possivel identificar o CNPJ no certificado por nenhuma das fontes aceitas " +
        "(Subject CN no formato 'Razao Social:CNPJ' ou atributo Subject serialNumber, OID 2.5.4.5). " +
        "Cadastro recusado por seguranca - nenhuma suposicao foi feita sobre um formato alternativo.",
    );
    this.name = "CnpjNaoIdentificadoNoCertificadoError";
  }
}

export class CnpjCertificadoIncompativelError extends Error {
  constructor() {
    super("O CNPJ identificado no certificado nao corresponde ao CNPJ do estabelecimento.");
    this.name = "CnpjCertificadoIncompativelError";
  }
}

export class CnpjCertificadoAmbiguoError extends Error {
  constructor(cnpjDoCn: string, cnpjDoSerialNumber: string) {
    super(
      `O certificado declara CNPJs diferentes em suas fontes de identificacao: Subject CN indica ` +
        `"${cnpjDoCn}" e Subject serialNumber (OID 2.5.4.5) indica "${cnpjDoSerialNumber}". ` +
        "Cadastro recusado por seguranca - as fontes devem concordar quando ambas estao presentes.",
    );
    this.name = "CnpjCertificadoAmbiguoError";
  }
}

export class CertificadoSemCapacidadeAssinaturaError extends Error {
  constructor() {
    super(
      "O certificado declara explicitamente a extensao keyUsage sem a capacidade digitalSignature - " +
        "a propria Autoridade Certificadora declara que esta chave nao pode ser usada para assinatura " +
        "digital. Cadastro recusado (nao e um aviso: keyUsage presente e restritivo e uma negacao " +
        "tecnica explicita, nao uma omissao).",
    );
    this.name = "CertificadoSemCapacidadeAssinaturaError";
  }
}
