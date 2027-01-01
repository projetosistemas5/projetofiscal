/**
 * Leituras de apoio EXCLUSIVAS da camada de autorizacao da API /v1 (Etapa 6) -
 * nunca logica fiscal (emissao/numeracao/assinatura/provider): so SELECTs
 * simples, usados para descobrir o `estabelecimento_id` de um documento/
 * solicitacao ANTES de decidir se o sistema comercial autenticado pode
 * acessa-lo. A logica fiscal em si continua inteiramente em
 * servicos/emissao.ts, servicos/consulta.ts e servicos/cancelamento.ts
 * (reaproveitados sem alteracao - ver http/rotasV1.ts).
 */
import type { PgLike } from "@motor-fiscal/database";

export async function buscarEstabelecimentoDoDocumentoPorChave(
  db: PgLike,
  chaveAcesso: string,
): Promise<string | null> {
  const r = await db.query<{ estabelecimento_id: string }>(
    `SELECT estabelecimento_id FROM documentos_fiscais WHERE chave_acesso = $1`,
    [chaveAcesso],
  );
  return r.rows[0]?.estabelecimento_id ?? null;
}

export interface SolicitacaoApiV1 {
  encontrada: boolean;
  sistemaComercialId?: string;
  estabelecimentoId?: string;
  documentoId?: string | null;
  chaveAcesso?: string | null;
  status?: string | null;
  protocolo?: string | null;
  codigoRejeicao?: string | null;
  motivoRejeicao?: string | null;
}

export async function consultarSolicitacaoPorId(db: PgLike, solicitacaoId: string): Promise<SolicitacaoApiV1> {
  const r = await db.query<{
    sistema_comercial_id: string;
    estabelecimento_id: string;
    documento_id: string | null;
    chave_acesso: string | null;
    status: string | null;
    protocolo: string | null;
    codigo_rejeicao: string | null;
    motivo_rejeicao: string | null;
  }>(
    `SELECT s.sistema_comercial_id, s.estabelecimento_id, s.documento_id,
            d.chave_acesso, d.status, d.protocolo, d.codigo_rejeicao, d.motivo_rejeicao
     FROM solicitacoes_emissao s
     LEFT JOIN documentos_fiscais d ON d.id = s.documento_id
     WHERE s.id = $1`,
    [solicitacaoId],
  );
  const linha = r.rows[0];
  if (!linha) return { encontrada: false };
  return {
    encontrada: true,
    sistemaComercialId: linha.sistema_comercial_id,
    estabelecimentoId: linha.estabelecimento_id,
    documentoId: linha.documento_id,
    chaveAcesso: linha.chave_acesso,
    status: linha.status ?? "processando",
    protocolo: linha.protocolo,
    codigoRejeicao: linha.codigo_rejeicao,
    motivoRejeicao: linha.motivo_rejeicao,
  };
}

export interface XmlAutorizadoApiV1 {
  encontrado: boolean;
  estabelecimentoId?: string;
  status?: string;
  xmlAssinado?: string | null;
}

export async function buscarXmlPorChave(db: PgLike, chaveAcesso: string): Promise<XmlAutorizadoApiV1> {
  const r = await db.query<{ estabelecimento_id: string; status: string; xml_assinado: string | null }>(
    `SELECT estabelecimento_id, status, xml_assinado FROM documentos_fiscais WHERE chave_acesso = $1`,
    [chaveAcesso],
  );
  const doc = r.rows[0];
  if (!doc) return { encontrado: false };
  return {
    encontrado: true,
    estabelecimentoId: doc.estabelecimento_id,
    status: doc.status,
    xmlAssinado: doc.xml_assinado,
  };
}
