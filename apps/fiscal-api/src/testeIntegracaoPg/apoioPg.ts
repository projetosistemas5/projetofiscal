/**
 * Helper de teste para a Etapa 5.7 - equivalente, contra PostgreSQL REAL, do
 * apps/fiscal-api/src/testSupport/apoio.ts (que usa pg-mem). NUNCA usado fora
 * de apps/fiscal-api/src/testeIntegracaoPg/.
 *
 * Cada chamada de montarContextoPgReal() LIMPA (DROP TABLE) e recria o schema
 * no banco de teste antes de semear os dados ficticios - cada teste comeca de
 * um estado limpo e conhecido, nunca reaproveitando linhas de uma execucao
 * anterior.
 */
// Import profundo deliberado (nao via "@motor-fiscal/database" direto): o
// barrel principal do pacote nunca exporta postgresReal/ - mesmo isolamento
// estrutural de apps/fiscal-api/src/ambiente.ts, so que no lado do pacote de
// banco. So os arquivos de apps/fiscal-api/src/testeIntegracaoPg/ importam
// este subcaminho.
import {
  obterUrlDeTesteOuFalhar,
  criarPoolPostgresReal,
  encerrarPoolPostgresReal,
  prepararSchemaReal,
  limparBancoDeTeste,
} from "@motor-fiscal/database/dist/postgresReal/conexaoTeste.js";
import type { PgLike } from "@motor-fiscal/database";
import { MockFiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { seedEmissorFicticio, type EmissorFicticioSeed } from "../seedFicticio.js";

export interface ContextoPgReal {
  db: PgLike;
  provider: MockFiscalAuthorizationProvider;
  seed: EmissorFicticioSeed;
  url: string;
}

export async function montarContextoPgReal(): Promise<ContextoPgReal> {
  const url = obterUrlDeTesteOuFalhar();
  const db = criarPoolPostgresReal(url);
  await limparBancoDeTeste(db, url);
  await prepararSchemaReal(db, url);
  const seed = await seedEmissorFicticio(db);
  const provider = new MockFiscalAuthorizationProvider();
  return { db, provider, seed, url };
}

/** Semeia uma SEGUNDA empresa ficticia independente, para os testes de isolamento multiempresa (item D). */
export async function semearSegundaEmpresa(db: PgLike): Promise<EmissorFicticioSeed> {
  return seedEmissorFicticio(db);
}

export async function encerrarContextoPgReal(ctx: ContextoPgReal): Promise<void> {
  await encerrarPoolPostgresReal(ctx.db);
}
