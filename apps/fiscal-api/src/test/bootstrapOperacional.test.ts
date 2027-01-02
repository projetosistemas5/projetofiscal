/**
 * Testes de bootstrapOperacional.ts (Etapa 4.1) - tudo injetado (pool falso, factory de
 * Supabase falsa), nunca rede real. Confirmam: injecao correta de dependencias, e que uma
 * falha em qualquer etapa posterior nunca deixa um recurso ja aberto sem fechar.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { bootstrapOperacional } from "../runtimeOperacional/bootstrapOperacional.js";
import type { PgLike, PgClientLike } from "@motor-fiscal/database";

function envValido(): NodeJS.ProcessEnv {
  return {
    DATABASE_URL: "postgres://usuario:senha@db.exemplo.com:5432/postgres",
    SUPABASE_URL: "https://exemplo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "chave-ficticia",
    PORTAL_BASE_URL: "https://portal.exemplo.com",
    PORTAL_CORS_ORIGENS_PERMITIDAS: "https://portal.exemplo.com",
    FISCAL_KEK_VERSAO_ATIVA: "1",
    FISCAL_KEK_V1: randomBytes(32).toString("base64"),
    FISCAL_OTP_HMAC_VERSAO_ATIVA: "1",
    FISCAL_OTP_HMAC_V1: randomBytes(32).toString("base64"),
  } as unknown as NodeJS.ProcessEnv;
}

class PoolFalso implements PgLike {
  public encerrado = false;
  public queries: string[] = [];
  constructor(private readonly falharNoSelect = false) {}

  async query<T = unknown>(sql: string): Promise<{ rows: T[] }> {
    this.queries.push(sql);
    if (this.falharNoSelect) {
      throw new Error("falha simulada de conexao PostgreSQL");
    }
    return { rows: [] };
  }

  async connect(): Promise<PgClientLike> {
    throw new Error("nao usado neste fake");
  }

  async end(): Promise<void> {
    this.encerrado = true;
  }
}

function fabricaClienteSupabaseFalsa(deveFalhar = false) {
  return () => {
    if (deveFalhar) throw new Error("falha simulada de inicializacao do Storage");
    return {
      storage: {
        from() {
          return {
            async upload() {
              return { data: null, error: null };
            },
            async download() {
              return { data: null, error: { message: "Object not found" } };
            },
            async remove() {
              return { data: [], error: null };
            },
          };
        },
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;
  };
}

test("injeta corretamente db/armazenamentoCertificados/provedorKek a partir das fabricas informadas", async () => {
  const pool = new PoolFalso();
  const dependencias = await bootstrapOperacional({
    env: envValido(),
    fabricaPool: () => pool,
    fabricaClienteSupabase: fabricaClienteSupabaseFalsa(),
  });

  assert.equal(dependencias.db, pool);
  assert.ok(dependencias.provedorKek.obterAtiva().chave.length === 32);
  assert.ok(dependencias.provedorOtpHmac.obterAtivo().segredo.length === 32);
  assert.equal(dependencias.portalBaseUrl, "https://portal.exemplo.com");
  assert.deepEqual(dependencias.portalCorsOrigensPermitidas, ["https://portal.exemplo.com"]);
  assert.ok(pool.queries.some((sql) => sql.includes("SELECT 1")));

  await dependencias.enviadorEmail.enviar("destino@exemplo.com", "assunto", "corpo");

  await dependencias.encerrar();
  assert.equal(pool.encerrado, true);
});

test("configuracao incompleta falha ANTES de chamar qualquer fabrica de pool/Storage", async () => {
  let fabricaPoolChamada = false;
  const env = envValido();
  delete (env as Record<string, unknown>).SUPABASE_URL;

  await assert.rejects(
    bootstrapOperacional({
      env,
      fabricaPool: () => {
        fabricaPoolChamada = true;
        return new PoolFalso();
      },
      fabricaClienteSupabase: fabricaClienteSupabaseFalsa(),
    }),
  );
  assert.equal(fabricaPoolChamada, false, "a fabrica de pool nunca deveria ter sido chamada");
});

test("KEK invalida falha ANTES de chamar qualquer fabrica de pool/Storage", async () => {
  let fabricaPoolChamada = false;
  const env = envValido();
  delete (env as Record<string, unknown>).FISCAL_KEK_V1;

  await assert.rejects(
    bootstrapOperacional({
      env,
      fabricaPool: () => {
        fabricaPoolChamada = true;
        return new PoolFalso();
      },
      fabricaClienteSupabase: fabricaClienteSupabaseFalsa(),
    }),
  );
  assert.equal(fabricaPoolChamada, false);
});

test("segredo HMAC do OTP invalido falha ANTES de chamar qualquer fabrica de pool/Storage", async () => {
  let fabricaPoolChamada = false;
  const env = envValido();
  delete (env as Record<string, unknown>).FISCAL_OTP_HMAC_V1;

  await assert.rejects(
    bootstrapOperacional({
      env,
      fabricaPool: () => {
        fabricaPoolChamada = true;
        return new PoolFalso();
      },
      fabricaClienteSupabase: fabricaClienteSupabaseFalsa(),
    }),
  );
  assert.equal(fabricaPoolChamada, false);
});

test("falha ao confirmar a conexao PostgreSQL (SELECT 1) fecha o pool ja aberto antes de propagar o erro", async () => {
  const pool = new PoolFalso(true);
  await assert.rejects(
    bootstrapOperacional({
      env: envValido(),
      fabricaPool: () => pool,
      fabricaClienteSupabase: fabricaClienteSupabaseFalsa(),
    }),
  );
  assert.equal(pool.encerrado, true, "o pool aberto deveria ter sido fechado apos a falha");
});

test("falha na inicializacao do Storage fecha o pool PostgreSQL ja aberto e confirmado antes de propagar o erro", async () => {
  const pool = new PoolFalso();
  await assert.rejects(
    bootstrapOperacional({
      env: envValido(),
      fabricaPool: () => pool,
      fabricaClienteSupabase: fabricaClienteSupabaseFalsa(true),
    }),
  );
  assert.ok(pool.queries.some((sql) => sql.includes("SELECT 1")), "o PostgreSQL deveria ter sido confirmado antes do Storage");
  assert.equal(pool.encerrado, true, "o pool aberto deveria ter sido fechado apos a falha do Storage");
});
