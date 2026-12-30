/**
 * Validacao XSD da NFC-e, Etapa 5 do PLANO_DE_EXECUCAO.md.
 * Usa os schemas OFICIAIS baixados do Portal Nacional nesta rodada (ver
 * tests/fixtures/schemas/README.md) - nunca um schema inventado/simplificado.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { validateXML } from "xmllint-wasm";

export interface ResultadoValidacaoXsd {
  valido: boolean;
  erros: string[];
}

const ARQUIVOS_SCHEMA = [
  "nfe_v4.00.xsd",
  "leiauteNFe_v4.00.xsd",
  "tiposBasico_v4.00.xsd",
  "DFeTiposBasicos_v1.00.xsd",
  "xmldsig-core-schema_v1.01.xsd",
] as const;

export async function validarXmlContraSchemaOficial(
  xml: string,
  raizSchemas: string,
): Promise<ResultadoValidacaoXsd> {
  const conteudos = await Promise.all(
    ARQUIVOS_SCHEMA.map((nome) => readFile(resolve(raizSchemas, "NFe", nome), "utf-8")),
  );
  const [nfeXsd, ...dependencias] = conteudos;
  const [, ...nomesDependencias] = ARQUIVOS_SCHEMA;

  const resultado = await validateXML({
    xml: [{ fileName: "documento.xml", contents: xml }],
    schema: [nfeXsd],
    preload: dependencias.map((contents, idx) => ({
      fileName: nomesDependencias[idx],
      contents,
    })),
  });

  return {
    valido: resultado.valid,
    erros: resultado.errors.map((e) => e.rawMessage ?? e.message ?? JSON.stringify(e)),
  };
}
