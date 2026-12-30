/**
 * Calculo da chave de acesso da NFe/NFCe (44 digitos) e seu digito verificador (modulo 11).
 * Estrutura: cUF(2) + AAMM(4) + CNPJ(14) + mod(2) + serie(3) + nNF(9) + tpEmis(1) + cNF(8) + cDV(1)
 * Fonte da estrutura: MOC 7.0 / Anexo I (LEVANTAMENTO_TECNICO.md, secao 4.2).
 */

export function calcularDigitoVerificador(chave43: string): number {
  if (!/^\d{43}$/.test(chave43)) {
    throw new Error(
      `calcularDigitoVerificador: esperados 43 digitos, recebido ${chave43.length}`,
    );
  }
  const pesos = [2, 3, 4, 5, 6, 7, 8, 9];
  let soma = 0;
  let pesoIdx = 0;
  for (let i = chave43.length - 1; i >= 0; i--) {
    const digito = Number(chave43[i]);
    soma += digito * pesos[pesoIdx % pesos.length];
    pesoIdx++;
  }
  const resto = soma % 11;
  const dv = resto < 2 ? 0 : 11 - resto;
  return dv;
}

export interface PartesChave {
  cUF: string; // 2 digitos (codigo IBGE da UF)
  aamm: string; // 4 digitos (ano+mes de emissao)
  cnpj: string; // 14 digitos
  modelo: string; // 2 digitos ("65" para NFC-e)
  serie: string; // 3 digitos
  numero: string; // 9 digitos
  tpEmis: string; // 1 digito
  cNF: string; // 8 digitos (codigo numerico aleatorio)
}

export function montarChaveAcesso(p: PartesChave): string {
  const chave43 =
    p.cUF.padStart(2, "0") +
    p.aamm +
    p.cnpj.padStart(14, "0") +
    p.modelo.padStart(2, "0") +
    p.serie.padStart(3, "0") +
    p.numero.padStart(9, "0") +
    p.tpEmis +
    p.cNF.padStart(8, "0");
  const dv = calcularDigitoVerificador(chave43);
  return chave43 + String(dv);
}

/** Gera um cNF (codigo numerico de 8 digitos) pseudo-aleatorio - uso apenas em teste local. */
export function gerarCNFAleatorio(): string {
  return String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
}
