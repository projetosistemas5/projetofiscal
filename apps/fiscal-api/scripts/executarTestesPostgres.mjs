#!/usr/bin/env node
/**
 * Orquestrador dos testes de integracao com PostgreSQL REAL (Etapa 5.7,
 * RELATORIO_ETAPA_5_7.md / docs/ETAPA_5_7_POSTGRESQL_REAL.md).
 *
 * Dois modos, decididos so pela presenca de TEST_DATABASE_URL no ambiente:
 *
 * 1) TEST_DATABASE_URL ja definida (ex.: via .env.test.local, carregado pelo
 *    proprio script "test:postgres" com --env-file-if-exists) - usa esse
 *    Postgres local existente (instalado manualmente pelo usuario). NUNCA
 *    inicia nem apaga nada nesse caso alem do schema do banco de teste.
 *
 * 2) TEST_DATABASE_URL ausente - sobe um Postgres real embutido (pacote npm
 *    "embedded-postgres", binarios oficiais via GitHub/Maven - usado porque o
 *    instalador oficial da EnterpriseDB esta bloqueado nesta rede, ver
 *    RELATORIO_ETAPA_5_7.md secao de diagnostico), roda os testes, e
 *    derruba/apaga essa instancia embutida ao final - nunca persiste entre
 *    execucoes, nunca fica em 5432 (porta fixa 55432, exclusiva desta rotina).
 *
 * Em ambos os casos, a validacao de host/nome do banco (packages/database/
 * src/postgresReal/conexaoTeste.ts) e repetida dentro dos proprios testes -
 * este script NUNCA e a unica camada de protecao.
 *
 * Se os testes falharem ou o Postgres (de qualquer um dos dois modos) nao
 * estiver disponivel, o processo termina com codigo de saida != 0 - nunca
 * reporta sucesso sem ter executado os testes de verdade.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BANCO_DE_TESTE = "motor_fiscal_testes";
const PORTA_EMBUTIDA = 55432;
const USUARIO_EMBUTIDO = "motor_fiscal_teste";

function rodarNodeTest(env) {
  return new Promise((resolve) => {
    // --test-concurrency=1: os arquivos deste diretorio compartilham UM UNICO
    // banco de teste (motor_fiscal_testes) e cada um faz DROP/CREATE TABLE no
    // proprio setup (apoioPg.ts) - rodar arquivos de teste em paralelo faria
    // dois arquivos derrubarem/recriarem o schema um por cima do outro ao
    // mesmo tempo (confirmado nesta rodada: "duplicate key value violates
    // unique constraint pg_type_typname_nsp_index"). A concorrencia REAL que
    // esta etapa precisa testar e DENTRO de cada teste (Promise.all contra o
    // mesmo pool), nunca entre arquivos de teste diferentes.
    const proc = spawn(
      process.execPath,
      ["--test", "--test-concurrency=1", "dist/testeIntegracaoPg/**/*.test.js"],
      { stdio: "inherit", env, shell: false },
    );
    proc.on("exit", (codigo) => resolve(codigo ?? 1));
  });
}

async function executarComPostgresExterno() {
  console.log(
    `[test:postgres] TEST_DATABASE_URL ja definida no ambiente - usando Postgres local existente (nao sera iniciado nem apagado nenhum servidor por este script).`,
  );
  return rodarNodeTest(process.env);
}

async function executarComPostgresEmbutido() {
  console.log(
    `[test:postgres] TEST_DATABASE_URL nao definida - subindo Postgres real embutido (embedded-postgres) ` +
      `em 127.0.0.1:${PORTA_EMBUTIDA}, exclusivo desta execucao...`,
  );

  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const dataDir = await mkdtemp(join(tmpdir(), "motor-fiscal-pg-teste-"));
  const senha = randomBytes(24).toString("base64url");

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    port: PORTA_EMBUTIDA,
    user: USUARIO_EMBUTIDO,
    password: senha,
    persistent: false,
    onLog: (msg) => process.env.MOTOR_FISCAL_DEBUG_PG && console.log(`[postgres-embutido] ${msg}`),
    onError: (err) => console.error(`[postgres-embutido][erro] ${err}`),
  });

  let codigoSaida = 1;
  try {
    await pg.initialise();
    await pg.start();
    await pg.createDatabase(BANCO_DE_TESTE);

    const url = `postgres://${USUARIO_EMBUTIDO}:${senha}@127.0.0.1:${PORTA_EMBUTIDA}/${BANCO_DE_TESTE}`;
    console.log(
      `[test:postgres] Postgres embutido pronto (127.0.0.1:${PORTA_EMBUTIDA}/${BANCO_DE_TESTE}). Executando testes...`,
    );
    codigoSaida = await rodarNodeTest({ ...process.env, TEST_DATABASE_URL: url });
  } catch (erro) {
    console.error(`[test:postgres] Falha ao preparar o Postgres embutido: ${erro?.message ?? erro}`);
    codigoSaida = 1;
  } finally {
    try {
      await pg.stop();
    } catch {
      // stop() ja limpa o diretorio (persistent:false); ignora erro de parada
      // de um processo que pode nem ter chegado a subir.
    }
    await rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
  }
  return codigoSaida;
}

const codigo = process.env.TEST_DATABASE_URL
  ? await executarComPostgresExterno()
  : await executarComPostgresEmbutido();

if (codigo !== 0) {
  console.error(`[test:postgres] Testes de integracao PostgreSQL FALHARAM (codigo ${codigo}).`);
}
process.exit(codigo);
