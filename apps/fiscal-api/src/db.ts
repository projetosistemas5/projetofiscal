/**
 * Unica forma de acesso a dados desta aplicacao: o banco de simulacao em
 * memoria de @motor-fiscal/database. Nenhum outro import de banco existe
 * neste arquivo nem em nenhum outro desta etapa - ver ambiente.ts.
 */
import { criarBancoSimulado, type PgLike } from "@motor-fiscal/database";

let instancia: PgLike | null = null;

export function obterBancoSimulado(): PgLike {
  if (!instancia) {
    instancia = criarBancoSimulado().pool;
  }
  return instancia;
}

/** Usado pelos testes automatizados, que precisam de um banco novo por teste. */
export function criarNovaInstanciaParaTeste(): PgLike {
  instancia = criarBancoSimulado().pool;
  return instancia;
}
