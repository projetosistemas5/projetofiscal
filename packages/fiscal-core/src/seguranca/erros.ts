/**
 * Erros do modulo de criptografia de certificados (secao 8.1/8.1.1 do LEVANTAMENTO_TECNICO.md).
 * Nenhuma mensagem aqui inclui valores sensiveis (KEK, DEK, PFX, senha) - apenas metadados
 * estruturais (tamanhos esperados x recebidos, numeros de versao, nomes de campo).
 */

export class KekInvalidaError extends Error {
  constructor(motivo: string) {
    super(`KEK invalida: ${motivo}`);
    this.name = "KekInvalidaError";
  }
}

export class KekVersaoIndisponivelError extends Error {
  constructor(versao: number) {
    super(`KEK versao ${versao} nao esta configurada neste ambiente.`);
    this.name = "KekVersaoIndisponivelError";
  }
}

export class FalhaAutenticacaoError extends Error {
  constructor(contexto: string) {
    super(
      `Falha na verificacao de autenticidade/integridade (${contexto}). ` +
        `Os dados podem estar corrompidos ou adulterados, ou a chave utilizada nao corresponde.`,
    );
    this.name = "FalhaAutenticacaoError";
  }
}

export class DadosCriptografadosInvalidosError extends Error {
  constructor(motivo: string) {
    super(`Dados criptografados invalidos ou incompletos: ${motivo}`);
    this.name = "DadosCriptografadosInvalidosError";
  }
}
