/**
 * Script da Etapa 5 (PLANO_DE_EXECUCAO.md): valida o XML assinado (Etapa 4) contra os
 * schemas OFICIAIS baixados do Portal Nacional nesta rodada (tests/fixtures/schemas).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validarXmlContraSchemaOficial } from "../validation/validarXsd.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const raizProjeto = resolve(__dirname, "../../../..");
const xmlAssinado = resolve(raizProjeto, "tests/fixtures/xml-exemplos/nfce-exemplo-assinado.xml");
const raizSchemas = resolve(raizProjeto, "tests/fixtures/schemas");
const relatorioDestino = resolve(raizProjeto, "tests/fixtures/xml-exemplos/resultado-validacao-xsd.txt");

async function main() {
  console.log("[Etapa 5] Lendo XML assinado (Etapa 4) e schemas oficiais (pacote 010i v1.03)...");
  const xml = readFileSync(xmlAssinado, "utf-8");

  console.log("[Etapa 5] Validando com xmllint-wasm contra NFe/nfe_v4.00.xsd...");
  const resultado = await validarXmlContraSchemaOficial(xml, raizSchemas);

  const linhas: string[] = [];
  linhas.push(`Data/hora da validacao: ${new Date().toISOString()}`);
  linhas.push(`Arquivo validado: ${xmlAssinado}`);
  linhas.push(`Schema raiz: tests/fixtures/schemas/NFe/nfe_v4.00.xsd (pacote oficial 010i v1.03)`);
  linhas.push(`Resultado: ${resultado.valido ? "VALIDO" : "INVALIDO"}`);
  linhas.push(`Quantidade de erros: ${resultado.erros.length}`);
  for (const erro of resultado.erros) {
    linhas.push(`- ${erro}`);
  }
  const relatorioTexto = linhas.join("\n");
  writeFileSync(relatorioDestino, relatorioTexto, "utf-8");

  console.log(relatorioTexto);
  console.log("\nRelatorio completo gravado em:", relatorioDestino);

  if (!resultado.valido) {
    process.exitCode = 1;
  }
}

main();
