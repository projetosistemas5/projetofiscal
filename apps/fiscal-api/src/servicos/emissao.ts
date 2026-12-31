/**
 * Orquestracao completa de uma emissao simulada (Etapa 5.5):
 * validar -> checar idempotencia -> numerar atomicamente -> montar XML ->
 * assinar (certificado ficticio) -> validar XSD -> chamar o provider
 * (simulado) -> persistir resultado -> (se erro temporario) enfileirar
 * reprocessamento.
 *
 * Esta funcao NUNCA depende de uma implementacao concreta do provider -
 * recebe um FiscalAuthorizationProvider por parametro (injecao de
 * dependencia), hoje sempre MockFiscalAuthorizationProvider.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { PgLike } from "@motor-fiscal/database";
import type { NFCeFicticia } from "@motor-fiscal/shared";
import {
  buildNFCeXml,
  assinarNFCe,
  extrairChaveECertificadoDePfx,
  validarXmlContraSchemaOficial,
  type FiscalAuthorizationProvider,
} from "@motor-fiscal/fiscal-core";
import { obterProximoNumeroAtomico } from "./numeracao.js";
import { statusFinalParaErroComunicacao } from "./statusErroComunicacao.js";
import {
  SolicitacaoEmissaoSchema,
  ConflitoIdempotenciaError,
  type SolicitacaoEmissaoInput,
  type ResultadoEmissao,
} from "./tiposApi.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAIZ_PROJETO = resolve(__dirname, "../../../..");
const RAIZ_SCHEMAS = resolve(RAIZ_PROJETO, "tests/fixtures/schemas");
const PFX_CAMINHO = resolve(RAIZ_PROJETO, "tests/fixtures/certificado-teste/certificado-teste.pfx");
const PFX_SENHA = "teste1234";

function calcularPayloadHash(input: SolicitacaoEmissaoInput): string {
  const canonico = JSON.stringify({
    estabelecimentoId: input.estabelecimentoId,
    serieId: input.serieId,
    emitente: input.emitente,
    itens: input.itens,
  });
  return createHash("sha256").update(canonico).digest("hex");
}

function obterIdInfNFe(xml: string): string {
  const match = xml.match(/<infNFe[^>]*\sId="([^"]+)"/);
  if (!match) throw new Error("Nao foi possivel localizar o atributo Id de <infNFe>.");
  return match[1];
}

async function buscarSolicitacaoExistente(
  db: PgLike,
  input: SolicitacaoEmissaoInput,
): Promise<{ id: string; payload_hash: string; documento_id: string | null } | null> {
  const r = await db.query<{ id: string; payload_hash: string; documento_id: string | null }>(
    `SELECT id, payload_hash, documento_id FROM solicitacoes_emissao
     WHERE sistema_comercial_id = $1 AND estabelecimento_id = $2 AND identificador_idempotencia = $3`,
    [input.sistemaComercialId, input.estabelecimentoId, input.identificadorIdempotencia],
  );
  return r.rows[0] ?? null;
}

async function montarResultadoDeDocumentoExistente(
  db: PgLike,
  solicitacaoId: string,
  documentoId: string,
): Promise<ResultadoEmissao> {
  const r = await db.query<{
    chave_acesso: string;
    status: string;
    protocolo: string | null;
    codigo_rejeicao: string | null;
    motivo_rejeicao: string | null;
  }>(
    `SELECT chave_acesso, status, protocolo, codigo_rejeicao, motivo_rejeicao
     FROM documentos_fiscais WHERE id = $1`,
    [documentoId],
  );
  const doc = r.rows[0];
  return {
    solicitacaoId,
    documentoId,
    chaveAcesso: doc.chave_acesso,
    status: doc.status,
    protocolo: doc.protocolo ?? undefined,
    codigoRejeicao: doc.codigo_rejeicao ?? undefined,
    motivoRejeicao: doc.motivo_rejeicao ?? undefined,
    reutilizadoPorIdempotencia: true,
  };
}

export async function emitirDocumentoSimulado(
  db: PgLike,
  provider: FiscalAuthorizationProvider,
  entrada: unknown,
): Promise<ResultadoEmissao> {
  const input = SolicitacaoEmissaoSchema.parse(entrada);
  const payloadHash = calcularPayloadHash(input);

  const existente = await buscarSolicitacaoExistente(db, input);
  if (existente) {
    if (existente.payload_hash !== payloadHash) {
      throw new ConflitoIdempotenciaError();
    }
    if (existente.documento_id) {
      return montarResultadoDeDocumentoExistente(db, existente.id, existente.documento_id);
    }
    // Solicitacao registrada mas sem documento associado ainda (corrida rara) -
    // nao reprocessa: evita duplicidade, sinaliza estado transitorio.
    return {
      solicitacaoId: existente.id,
      documentoId: null,
      chaveAcesso: null,
      status: "processando",
      reutilizadoPorIdempotencia: true,
    };
  }

  const solicitacao = await db.query<{ id: string }>(
    `INSERT INTO solicitacoes_emissao
       (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING id`,
    [
      input.sistemaComercialId,
      input.estabelecimentoId,
      input.identificadorIdempotencia,
      payloadHash,
      JSON.stringify(input),
    ],
  );
  const solicitacaoId = solicitacao.rows[0].id;

  const { numero } = await obterProximoNumeroAtomico(db, input.serieId, "simulacao");

  const dadosNFCe: NFCeFicticia = {
    emitente: input.emitente,
    itens: input.itens,
    serie: 1,
    numero,
    // NFCeFicticiaSchema exige este literal por tipo - buildNFCeXml nunca le este
    // campo (so usa emitente/itens/serie/numero); tpAmb no XML gerado fica fixo
    // em "2" (homologacao) independente deste valor - nao e uma afirmacao fiscal,
    // e so para satisfazer o tipo existente sem duplicar o schema de shared.
    ambiente: "homologacao",
  };

  const { xml, chaveAcesso } = buildNFCeXml(dadosNFCe);
  const idInfNFe = obterIdInfNFe(xml);
  const { privateKeyPem, certificatePem } = extrairChaveECertificadoDePfx(PFX_CAMINHO, PFX_SENHA);
  const xmlAssinado = assinarNFCe({ xml, idInfNFe, privateKeyPem, certificatePem });

  const validacaoXsd = await validarXmlContraSchemaOficial(xmlAssinado, RAIZ_SCHEMAS);

  const documento = await db.query<{ id: string }>(
    `INSERT INTO documentos_fiscais
       (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente,
        chave_acesso, status, xml, xml_assinado, cenario_simulado)
     VALUES ($1, $2, $3, 1, $4, 'simulacao', $5, 'pendente_retorno', $6, $7, $8)
     RETURNING id`,
    [
      solicitacaoId,
      input.serieId,
      input.estabelecimentoId,
      numero,
      chaveAcesso,
      xml,
      xmlAssinado,
      input.cenarioSimulado ?? "autorizacao",
    ],
  );
  const documentoId = documento.rows[0].id;

  await db.query(`UPDATE solicitacoes_emissao SET documento_id = $1 WHERE id = $2`, [
    documentoId,
    solicitacaoId,
  ]);

  if (!validacaoXsd.valido) {
    // Falha interna de geracao (nao deveria ocorrer com o gerador proprio) -
    // nunca chama o provider com XML invalido.
    await db.query(
      `UPDATE documentos_fiscais SET status = 'rejeitado', codigo_rejeicao = 'XSD',
         motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2`,
      [`Falha de validacao XSD interna: ${validacaoXsd.erros.join("; ").slice(0, 500)}`, documentoId],
    );
    return {
      solicitacaoId,
      documentoId,
      chaveAcesso,
      status: "rejeitado",
      codigoRejeicao: "XSD",
      motivoRejeicao: "Falha de validacao XSD interna (ver logs do servidor).",
      reutilizadoPorIdempotencia: false,
    };
  }

  const resultado = await provider.autorizar({
    chaveAcesso,
    xmlAssinado,
    ambiente: "simulacao",
    cenarioSimulado: input.cenarioSimulado,
  });

  return aplicarResultadoAutorizacao(db, documentoId, solicitacaoId, chaveAcesso, resultado);
}

async function aplicarResultadoAutorizacao(
  db: PgLike,
  documentoId: string,
  solicitacaoId: string,
  chaveAcesso: string,
  resultado: Awaited<ReturnType<FiscalAuthorizationProvider["autorizar"]>>,
): Promise<ResultadoEmissao> {
  if (resultado.tipo === "autorizado") {
    await db.query(
      `UPDATE documentos_fiscais SET status = 'autorizado', protocolo = $1, atualizado_em = now() WHERE id = $2`,
      [resultado.protocolo, documentoId],
    );
    await db.query(
      `INSERT INTO protocolos_transmissao (documento_id, tentativa, resposta_bruta, codigo, sucesso)
       VALUES ($1, 1, $2, NULL, true)`,
      [documentoId, JSON.stringify(resultado)],
    );
    return {
      solicitacaoId,
      documentoId,
      chaveAcesso,
      status: "autorizado",
      protocolo: resultado.protocolo,
      reutilizadoPorIdempotencia: false,
    };
  }

  if (resultado.tipo === "rejeitado") {
    await db.query(
      `UPDATE documentos_fiscais SET status = 'rejeitado', codigo_rejeicao = $1, motivo_rejeicao = $2, atualizado_em = now() WHERE id = $3`,
      [resultado.codigo, resultado.motivo, documentoId],
    );
    await db.query(
      `INSERT INTO protocolos_transmissao (documento_id, tentativa, resposta_bruta, codigo, sucesso)
       VALUES ($1, 1, $2, $3, false)`,
      [documentoId, JSON.stringify(resultado), resultado.codigo],
    );
    return {
      solicitacaoId,
      documentoId,
      chaveAcesso,
      status: "rejeitado",
      codigoRejeicao: resultado.codigo,
      motivoRejeicao: resultado.motivo,
      reutilizadoPorIdempotencia: false,
    };
  }

  // erro_comunicacao: enquanto ainda houver retentativa possivel
  // (temporario=true), o status fica interino em 'erro_comunicacao' - a
  // decisao entre permanecer assim ou avancar para 'situacao_desconhecida'
  // so e tomada quando o erro ja e final (sem mais retentativas previstas
  // aqui, ou ao esgotar a fila em fila.ts). Ver statusErroComunicacao.ts.
  const statusFinal = resultado.temporario
    ? "erro_comunicacao"
    : statusFinalParaErroComunicacao(resultado.transmissaoPotencialmenteRealizada);

  await db.query(
    `UPDATE documentos_fiscais SET status = $1, motivo_rejeicao = $2, atualizado_em = now() WHERE id = $3`,
    [statusFinal, resultado.motivo, documentoId],
  );
  await db.query(
    `INSERT INTO protocolos_transmissao (documento_id, tentativa, resposta_bruta, codigo, sucesso)
     VALUES ($1, 1, $2, NULL, false)`,
    [documentoId, JSON.stringify(resultado)],
  );
  if (resultado.temporario) {
    await db.query(
      `INSERT INTO fila_processamento (payload) VALUES ($1::jsonb)`,
      [JSON.stringify({ tipo: "reprocessar_autorizacao", documentoId, chaveAcesso })],
    );
  }
  return {
    solicitacaoId,
    documentoId,
    chaveAcesso,
    status: statusFinal,
    motivoErroComunicacao: resultado.motivo,
    reutilizadoPorIdempotencia: false,
  };
}
