/**
 * Conexao com PostgreSQL REAL, exclusiva dos testes de integracao locais da
 * Etapa 5.7 (RELATORIO_ETAPA_5_7.md). NENHUM outro modulo deste pacote ou de
 * apps/fiscal-api fora de apps/fiscal-api/src/testeIntegracaoPg/ importa este
 * arquivo - a mesma logica estrutural de isolamento ja usada em
 * apps/fiscal-api/src/ambiente.ts: a producao/simulacao nunca tem, no
 * codigo-fonte, um caminho para esta conexao.
 *
 * Guarda obrigatoria (secao 5 da autorizacao da Etapa 5.7): a string de
 * conexao e validada ANTES de qualquer uso - precisa apontar para host local
 * (localhost ou 127.0.0.1) E para o banco exclusivo "motor_fiscal_testes".
 * Qualquer outro host ou nome de banco interrompe a execucao imediatamente,
 * sem tentar conectar. A validacao e repetida em toda operacao destrutiva
 * (nunca confia apenas em quem criou o pool ter validado antes).
 */
import { Pool } from "pg";
import type { PgLike } from "../simulacao/db.js";
import { SCHEMA_SIMULACAO_SQL } from "../simulacao/schema.js";
import { TABELAS_CONHECIDAS_PARA_LIMPEZA } from "./migrationsReais.js";

const HOSTS_PERMITIDOS = new Set(["localhost", "127.0.0.1"]);
const BANCO_DE_TESTE_PERMITIDO = "motor_fiscal_testes";

export class DestinoDeTesteInvalidoError extends Error {
  constructor(motivo: string) {
    super(
      `Destino de teste PostgreSQL invalido: ${motivo}. Esta conexao so pode ` +
        `apontar para host local (localhost ou 127.0.0.1) e para o banco ` +
        `exclusivo "${BANCO_DE_TESTE_PERMITIDO}".`,
    );
    this.name = "DestinoDeTesteInvalidoError";
  }
}

/** Nunca loga a string inteira (pode conter senha) - so host/porta/banco. */
function descreverDestinoSemSenha(url: URL): string {
  return `${url.hostname}:${url.port || "5432"}/${url.pathname.replace(/^\//, "")}`;
}

export function validarDestinoDeTeste(connectionString: string): void {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new DestinoDeTesteInvalidoError("a string de conexao nao e uma URL valida");
  }
  if (!HOSTS_PERMITIDOS.has(url.hostname)) {
    throw new DestinoDeTesteInvalidoError(
      `host "${url.hostname}" nao permitido (destino: ${descreverDestinoSemSenha(url)})`,
    );
  }
  const nomeBanco = url.pathname.replace(/^\//, "");
  if (nomeBanco !== BANCO_DE_TESTE_PERMITIDO) {
    throw new DestinoDeTesteInvalidoError(
      `banco "${nomeBanco}" nao permitido (destino: ${descreverDestinoSemSenha(url)})`,
    );
  }
}

/**
 * Le TEST_DATABASE_URL do ambiente e valida. Lanca erro claro (nunca retorna
 * um valor "vazio"/ignorado) se a variavel nao estiver definida ou apontar
 * para um destino nao permitido.
 */
export function obterUrlDeTesteOuFalhar(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL nao definida. Configure um arquivo .env.test.local " +
        "(nao versionado - ja listado em .gitignore) com uma linha " +
        'TEST_DATABASE_URL=postgres://usuario:senha@127.0.0.1:5432/motor_fiscal_testes ' +
        'e execute "npm run test:postgres" (ver docs/ETAPA_5_7_POSTGRESQL_REAL.md).',
    );
  }
  validarDestinoDeTeste(url);
  return url;
}

export function criarPoolPostgresReal(connectionString: string): PgLike {
  validarDestinoDeTeste(connectionString);
  const pool = new Pool({ connectionString });
  return pool as unknown as PgLike;
}

export async function encerrarPoolPostgresReal(pool: PgLike): Promise<void> {
  await (pool as unknown as Pool).end();
}

/** Cria as tabelas do schema simulado (mesmo SQL usado pelo pg-mem) no banco real de teste. */
export async function prepararSchemaReal(pool: PgLike, connectionString: string): Promise<void> {
  validarDestinoDeTeste(connectionString);
  await pool.query(SCHEMA_SIMULACAO_SQL);
}

/**
 * Remove as tabelas do schema simulado (DROP TABLE, nunca DROP DATABASE) -
 * usada entre testes para garantir estado limpo. Revalida o destino antes de
 * qualquer operacao destrutiva, mesmo que o pool ja tenha sido validado na
 * criacao.
 *
 * A lista de tabelas removidas e a UNIAO com as das migrations reais (Etapa 3,
 * ver migrationsReais.ts) - apps/fiscal-api/src/testeIntegracaoPg/ roda arquivos de teste
 * dos dois tipos (schema simulado e migrations reais) contra o MESMO banco fisico de teste,
 * entao cada limpeza precisa saber remover as tabelas do OUTRO tipo tambem (DROP TABLE IF
 * EXISTS torna isso seguro mesmo quando a tabela nao existe no schema atual).
 */
export async function limparBancoDeTeste(pool: PgLike, connectionString: string): Promise<void> {
  validarDestinoDeTeste(connectionString);
  await pool.query(`DROP TABLE IF EXISTS ${TABELAS_CONHECIDAS_PARA_LIMPEZA.join(", ")} CASCADE;`);
  await pool.query(`DROP SCHEMA IF EXISTS auth CASCADE;`);
}
