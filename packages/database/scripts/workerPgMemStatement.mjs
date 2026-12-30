/**
 * Worker isolado (processo filho) para testar UMA instrucao SQL contra pg-mem,
 * depois de reaplicar as instrucoes anteriores que ja tinham sido bem-sucedidas.
 * Roda em processo separado para que um eventual travamento do pg-mem (ja
 * observado nesta rodada com corpos PL/pgSQL) possa ser interrompido de fora
 * via timeout, sem deixar o processo principal (ou o terminal) travado.
 */
import { readFileSync } from "node:fs";
import { newDb } from "pg-mem";

const [, , caminhoArquivo] = process.argv;
const { anteriores, nova } = JSON.parse(readFileSync(caminhoArquivo, "utf-8"));

const db = newDb({ autoCreateForeignKeyIndices: true });
db.public.registerFunction({
  name: "gen_random_uuid",
  returns: "uuid",
  implementation: () => crypto.randomUUID(),
});
// pg-mem nao traz estas funcoes nativamente para tipos char/varchar - sao padrao
// SQL/Postgres reais, registradas aqui apenas para permitir este teste local.
db.public.registerFunction({
  name: "char_length",
  args: ["text"],
  returns: "int",
  implementation: (s) => (s ?? "").length,
});
db.public.registerFunction({
  name: "length",
  args: ["text"],
  returns: "int",
  implementation: (s) => (s ?? "").length,
});

try {
  for (const sqlAnterior of anteriores) {
    db.public.none(sqlAnterior + ";");
  }
  db.public.none(nova + ";");
  process.stdout.write("RESULT_OK\n");
} catch (erro) {
  process.stdout.write("RESULT_ERROR:" + erro.message.replace(/\n/g, " | ") + "\n");
}
