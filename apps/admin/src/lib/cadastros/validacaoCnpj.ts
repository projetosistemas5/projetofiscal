/**
 * Validacao matematica de CNPJ (modulo 11 dos digitos verificadores) -
 * algoritmo publico e padronizado, nao e uma regra fiscal e nao envolve
 * nenhuma consulta externa (so os proprios digitos informados).
 */
const PESOS_PRIMEIRO_DIGITO = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_SEGUNDO_DIGITO = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

function calcularDigitoVerificador(digitos: number[], pesos: number[]): number {
  const soma = digitos.reduce((acumulado, digito, indice) => acumulado + digito * pesos[indice], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function somenteDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

/**
 * true somente se os 14 digitos forem matematicamente consistentes com os
 * dois digitos verificadores - rejeita tambem sequencias de digito unico
 * (ex.: "00000000000000"), que passariam no calculo mas nunca sao CNPJs
 * validos na pratica (convencao usada pela propria Receita Federal).
 */
export function cnpjEhValido(valorComOuSemMascara: string): boolean {
  const cnpj = somenteDigitos(valorComOuSemMascara);
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const digitos = cnpj.split("").map(Number);
  const base = digitos.slice(0, 12);

  const d1 = calcularDigitoVerificador(base, PESOS_PRIMEIRO_DIGITO);
  const d2 = calcularDigitoVerificador([...base, d1], PESOS_SEGUNDO_DIGITO);

  return digitos[12] === d1 && digitos[13] === d2;
}

export function formatarCnpj(valorComOuSemMascara: string): string {
  const d = somenteDigitos(valorComOuSemMascara).slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}
