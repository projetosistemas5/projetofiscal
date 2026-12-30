/**
 * Script da Etapa 3 (PLANO_DE_EXECUCAO.md): gera um XML ficticio de NFC-e e grava
 * em tests/fixtures/xml-exemplos/nfce-exemplo.xml para uso nas etapas 4 e 5.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nfceExemplo } from "@motor-fiscal/shared";
import { buildNFCeXml } from "../xml/buildNFCe.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const destino = resolve(__dirname, "../../../../tests/fixtures/xml-exemplos/nfce-exemplo.xml");

const { xml, chaveAcesso } = buildNFCeXml(nfceExemplo);

mkdirSync(dirname(destino), { recursive: true });
writeFileSync(destino, xml, "utf-8");

console.log("[Etapa 3] XML ficticio de NFC-e gerado com sucesso.");
console.log("Chave de acesso (ficticia):", chaveAcesso);
console.log("Arquivo:", destino);
console.log("Tamanho (bytes):", Buffer.byteLength(xml, "utf-8"));
