/**
 * Etapa 2 (PLANO_DE_EXECUCAO.md): tenta aplicar a migration inicial
 * (supabase/migrations/0001_init.sql) contra um motor Postgres-compativel
 * 100% local e em memoria (pg-mem), ja que Docker/Postgres nao estao
 * disponiveis neste ambiente (ver RELATORIO_ETAPA_E.md - impedimento registrado).
 *
 * Isto NAO substitui um teste real contra Postgres/Supabase: pg-mem e um
 * emulador parcial. Cada instrucao roda em um PROCESSO FILHO com timeout -
 * uma tentativa anterior em processo unico travou ao encontrar um corpo
 * PL/pgSQL (CREATE FUNCTION), sem erro e sem retorno; isolar por processo
 * garante que isso nunca mais trava este script nem deixa o terminal preso.
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const caminhoWorker = join(__dirname, "workerPgMemStatement.mjs");
const caminhoMigration = new URL("../../../supabase/migrations/0001_init.sql", import.meta.url);
const sql = readFileSync(caminhoMigration, "utf-8");

/**
 * Divide o SQL em instrucoes por ";", respeitando blocos dollar-quoted ($$ ... $$,
 * usados em corpos PL/pgSQL) - um split ingenuo por ";\n" quebra esses corpos em
 * fragmentos sem sentido, ja que eles tem varios ";" internos.
 */
function dividirEmInstrucoes(texto) {
  const resultado = [];
  let atual = "";
  let dentroDollarQuote = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    atual += ch;
    if (texto.startsWith("$$", i)) {
      dentroDollarQuote = !dentroDollarQuote;
    }
    if (ch === ";" && !dentroDollarQuote) {
      resultado.push(atual);
      atual = "";
    }
  }
  if (atual.trim().length > 0) resultado.push(atual);
  return resultado;
}

const instrucoes = dividirEmInstrucoes(sql)
  .map((s) => s.replace(/;\s*$/, "").trim())
  .filter((s) => s.replace(/^(\s*--.*\n?)+/gm, "").trim().length > 0);

const TIMEOUT_MS = 8000;
const pastaTmp = mkdtempSync(join(tmpdir(), "motor-fiscal-pgmem-"));

let sucesso = 0;
let falha = 0;
let travou = 0;
const anterioresComSucesso = [];
const relatorioLinhas = [];

console.log(
  `[Etapa 2] Aplicando ${instrucoes.length} instrucoes de supabase/migrations/0001_init.sql em pg-mem (processo isolado por instrucao, timeout ${TIMEOUT_MS}ms)...\n`,
);

for (let i = 0; i < instrucoes.length; i++) {
  const instrucao = instrucoes[i];
  const primeiraLinha =
    instrucao.split("\n").find((l) => !l.trim().startsWith("--"))?.trim() || "(instrucao sem titulo identificavel)";
  const arquivoEntrada = join(pastaTmp, `entrada-${i}.json`);
  writeFileSync(arquivoEntrada, JSON.stringify({ anteriores: anterioresComSucesso, nova: instrucao }), "utf-8");

  let linha;
  try {
    const saida = execFileSync(process.execPath, [caminhoWorker, arquivoEntrada], {
      timeout: TIMEOUT_MS,
      encoding: "utf-8",
    });
    if (saida.startsWith("RESULT_OK")) {
      sucesso++;
      anterioresComSucesso.push(instrucao);
      linha = `OK      | ${primeiraLinha.slice(0, 90)}`;
    } else {
      falha++;
      const msg = saida.replace("RESULT_ERROR:", "").trim();
      linha = `FALHA   | ${primeiraLinha.slice(0, 90)}\n          -> ${msg}`;
    }
  } catch (erro) {
    if (erro.signal || erro.code === "ETIMEDOUT" || erro.killed) {
      travou++;
      linha = `TRAVOU  | ${primeiraLinha.slice(0, 90)}\n          -> excedeu ${TIMEOUT_MS}ms (processo isolado foi encerrado; limitacao conhecida do pg-mem, provavelmente com corpo PL/pgSQL)`;
    } else {
      falha++;
      linha = `FALHA   | ${primeiraLinha.slice(0, 90)}\n          -> ${erro.message.split("\n")[0]}`;
    }
  }
  console.log(linha);
  relatorioLinhas.push(linha);
}

rmSync(pastaTmp, { recursive: true, force: true });

const resumo = `\n[Etapa 2] Resumo: ${sucesso} OK, ${falha} FALHA, ${travou} TRAVOU (timeout), de ${instrucoes.length} instrucoes no total.`;
console.log(resumo);
relatorioLinhas.push(resumo);

writeFileSync(
  new URL("../../../tests/fixtures/resultado-migration-local.txt", import.meta.url),
  relatorioLinhas.join("\n"),
  "utf-8",
);

if (falha > 0 || travou > 0) {
  process.exitCode = 1;
}
