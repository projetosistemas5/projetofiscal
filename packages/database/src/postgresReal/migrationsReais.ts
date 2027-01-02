/**
 * Aplica as migrations REAIS do repositorio (supabase/migrations/0001..000N), nao o schema
 * reduzido de simulacao (simulacao/schema.ts), contra um PostgreSQL real de teste.
 *
 * Por que isto existe separado de conexaoTeste.ts/prepararSchemaReal: o schema de simulacao
 * foi desenhado deliberadamente para tornar ESTRUTURALMENTE impossivel uma linha de
 * homologacao/producao entrar nele (toda coluna `ambiente` so aceita 'simulacao' - ver
 * simulacao/schema.ts). certificados e csc_historico sao, por natureza, SEMPRE homologacao/
 * producao (nunca simulacao) - misturar os dois no mesmo schema simplificado quebraria essa
 * garantia estrutural, ou exigiria reinventar ali uma copia das colunas/constraints reais
 * (risco de desalinhamento com as migrations de verdade, a mesma categoria de bug que o
 * projeto ja evita em CENARIOS_SIMULADOS_SQL - ver simulacao/schema.ts).
 *
 * Por isso, testes de servicos que giram em torno de certificados/CSC/configuracao fiscal
 * (Etapa 3) aplicam as migrations reais diretamente, exercitando exatamente as constraints,
 * indices e triggers que existem no Supabase real.
 *
 * Usado exclusivamente por apps/fiscal-api/src/testeIntegracaoPg/ - nunca pelo fluxo de
 * simulacao de emissao (mesmo isolamento estrutural de conexaoTeste.ts).
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PgLike } from "../simulacao/db.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
// Em dist/postgresReal/migrationsReais.js: sobe postgresReal -> dist -> database -> packages -> raiz do repo.
const RAIZ_REPOSITORIO = join(__dirname, "..", "..", "..", "..");
const DIRETORIO_MIGRATIONS = join(RAIZ_REPOSITORIO, "supabase", "migrations");

/**
 * Stub MINIMO de infraestrutura Supabase (schema auth, auth.uid(), papeis anon/authenticated/
 * service_role) - nunca aplicado a nenhum Supabase real (ali essa infraestrutura ja existe).
 * Identico ao usado manualmente na validacao local das migrations 0001-0009 (Etapa 1).
 */
export const BOOTSTRAP_AUTH_STUB_SQL = `
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text
);

CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END
$$;

GRANT anon TO CURRENT_USER;
GRANT authenticated TO CURRENT_USER;
GRANT service_role TO CURRENT_USER;

GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
`;

/**
 * Todas as tabelas conhecidas nesta base de teste compartilhada - a uniao das tabelas das
 * migrations reais (0001 a 0009) COM as do schema reduzido de simulacao (simulacao/schema.ts).
 *
 * Por que a uniao, e nao so as tabelas reais: apps/fiscal-api/src/testeIntegracaoPg/ roda
 * todos os arquivos de teste contra o MESMO banco fisico (motor_fiscal_testes) - alguns
 * usam o schema reduzido de simulacao (prepararSchemaReal), outros (Etapa 3) usam as
 * migrations reais (aplicarMigrationsReais). Varios nomes de tabela existem nos DOIS
 * schemas, com colunas diferentes (ex.: estabelecimentos, series, api_keys) - se a limpeza
 * de um schema so conhecesse suas proprias tabelas, um arquivo de teste rodando logo apos
 * outro que usou o schema diferente veria "relation ja existe" ao tentar recriar. DROP
 * TABLE IF EXISTS torna seguro incluir tabelas que nao existem no schema atual.
 */
const TABELAS_CONHECIDAS = [
  "idempotencia_sessoes_configuracao_fiscal",
  "codigos_verificacao_identidade",
  "eventos_sessao_configuracao_fiscal",
  "sessoes_configuracao_fiscal",
  "excecoes_permissao_estabelecimento",
  "permissoes_padrao_grupo",
  "autorizacoes_estabelecimento",
  "usuarios_titulares",
  "titulares",
  "historico_controladora_grupo",
  "grupos_empresariais",
  "usuarios_empresas",
  "usuarios",
  "fila_processamento",
  "logs_transmissao",
  "protocolos_transmissao",
  "eventos_fiscais",
  "itens_documento",
  "documentos_fiscais",
  "solicitacoes_emissao",
  "api_keys",
  "sistemas_comerciais",
  "numeracao_controle",
  "series",
  "regras_tributarias",
  "produtos_fiscais",
  "configuracoes_fiscais",
  "csc_historico",
  "certificados",
  "estabelecimentos",
  "empresas",
];

function listarArquivosDeMigrationOrdenados(): string[] {
  return readdirSync(DIRETORIO_MIGRATIONS)
    .filter((nome) => nome.endsWith(".sql"))
    .sort();
}

/** Aplica o stub de auth e, em seguida, cada migration real (0001..000N) em ordem. */
export async function aplicarMigrationsReais(pool: PgLike): Promise<void> {
  await pool.query(BOOTSTRAP_AUTH_STUB_SQL);
  for (const arquivo of listarArquivosDeMigrationOrdenados()) {
    const sql = readFileSync(join(DIRETORIO_MIGRATIONS, arquivo), "utf8");
    await pool.query(sql);
  }
}

/** Todas as tabelas conhecidas (uniao migrations reais + schema de simulacao) - ver comentario acima. */
export const TABELAS_CONHECIDAS_PARA_LIMPEZA = TABELAS_CONHECIDAS;

/** Remove todas as tabelas conhecidas e o schema auth do stub - estado limpo para o proximo teste. */
export async function limparMigrationsReais(pool: PgLike): Promise<void> {
  await pool.query(`DROP TABLE IF EXISTS ${TABELAS_CONHECIDAS.join(", ")} CASCADE;`);
  await pool.query(`DROP SCHEMA IF EXISTS auth CASCADE;`);
}
