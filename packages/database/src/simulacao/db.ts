/**
 * Cria uma instancia nova, isolada e em memoria do banco de simulacao (Etapa 5.5).
 *
 * Usa pg-mem (ja dependencia do projeto desde a Etapa 2) - nunca uma conexao
 * real. Cada chamada de criarBancoSimulado() retorna um banco NOVO e vazio
 * (util para isolar testes entre si).
 *
 * Limitacoes conhecidas do pg-mem usadas aqui, verificadas nesta rodada (ver
 * docs/ETAPA_5_5_SIMULACAO_FISCAL.md, secao 3.1):
 * - gen_random_uuid() nao e nativo: registrado manualmente via crypto.randomUUID().
 * - FOR UPDATE e aceito mas nao bloqueia de verdade (motor single-threaded).
 * - RLS nao existe em pg-mem (nao e usado para validar isolamento aqui).
 */
import { randomUUID } from "node:crypto";
import { newDb, DataType, type IMemoryDb } from "pg-mem";
import { SCHEMA_SIMULACAO_SQL } from "./schema.js";

export interface PgLike {
  query<T = any>(sql: string, params?: any[]): Promise<{ rows: T[] }>;
  connect(): Promise<PgClientLike>;
  end(): Promise<void>;
}

export interface PgClientLike {
  query<T = any>(sql: string, params?: any[]): Promise<{ rows: T[] }>;
  release(): void;
}

export interface BancoSimulado {
  pool: PgLike;
  memDb: IMemoryDb;
}

export function criarBancoSimulado(): BancoSimulado {
  const memDb = newDb({ autoCreateForeignKeyIndices: true });

  memDb.public.registerFunction({
    name: "gen_random_uuid",
    returns: DataType.uuid,
    implementation: () => randomUUID(),
    impure: true,
  });

  memDb.public.none(SCHEMA_SIMULACAO_SQL);

  const { Pool } = memDb.adapters.createPg();
  const pool = new Pool() as unknown as PgLike;

  return { pool, memDb };
}
