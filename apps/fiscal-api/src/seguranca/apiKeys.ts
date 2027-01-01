/**
 * API Keys dos sistemas comerciais (Etapa 6, secao 3 do pedido).
 *
 * - Geradas com CSPRNG (node:crypto randomBytes), 256 bits de entropia -
 *   impossivel de adivinhar por forca bruta.
 *   nunca ela propria: `chave_hash` e sempre o SHA-256 da chave completa.
 * - A chave completa e devolvida SOMENTE no momento da criacao
 *   (criarApiKey) - nenhuma funcao deste arquivo a recupera depois disso.
 * - Comparacao "segura": a chave apresentada nunca e comparada byte a byte
 *   contra um segredo guardado em memoria da aplicacao (o que exigiria
 *   crypto.timingSafeEqual para evitar vazamento por tempo de resposta) -
 *   em vez disso, o HASH da chave apresentada e usado como chave de busca
 *   indexada no banco (`WHERE chave_hash = $1`). Isso elimina a classe de
 *   ataque de tempo relevante aqui (nunca ha um loop de comparacao de
 *   caracteres em codigo de aplicacao) e e a pratica padrao para segredos
 *   com entropia alta guardados como hash (mesmo padrao usado por GitHub,
 *   Stripe etc. para tokens de API).
 */
import { randomBytes, createHash } from "node:crypto";
import type { PgLike } from "@motor-fiscal/database";

const PREFIXO_CHAVE = "mf_v1_";
const BYTES_ENTROPIA = 32; // 256 bits

export function gerarApiKey(): string {
  return PREFIXO_CHAVE + randomBytes(BYTES_ENTROPIA).toString("base64url");
}

export function hashApiKey(chave: string): string {
  return createHash("sha256").update(chave, "utf-8").digest("hex");
}

export interface ApiKeyCriada {
  id: string;
  /** Texto completo da chave - exibido/devolvido SOMENTE aqui, uma unica vez. */
  chave: string;
}

export async function criarApiKey(
  db: PgLike,
  sistemaComercialId: string,
  descricao?: string,
): Promise<ApiKeyCriada> {
  const chave = gerarApiKey();
  const chaveHash = hashApiKey(chave);
  const r = await db.query<{ id: string }>(
    `INSERT INTO api_keys (sistema_comercial_id, chave_hash, descricao)
     VALUES ($1, $2, $3) RETURNING id`,
    [sistemaComercialId, chaveHash, descricao ?? null],
  );
  return { id: r.rows[0].id, chave };
}

export async function revogarApiKey(db: PgLike, apiKeyId: string): Promise<void> {
  await db.query(`UPDATE api_keys SET revogada_em = now() WHERE id = $1 AND revogada_em IS NULL`, [
    apiKeyId,
  ]);
}

export type MotivoFalhaAutenticacao =
  | "cabecalho_ausente"
  | "formato_invalido"
  | "chave_nao_encontrada"
  | "chave_revogada"
  | "sistema_inativo";

export interface IdentidadeAutenticada {
  sistemaComercialId: string;
  apiKeyId: string;
}

export type ResultadoAutenticacao =
  | { sucesso: true; identidade: IdentidadeAutenticada }
  | { sucesso: false; motivo: MotivoFalhaAutenticacao };

/**
 * Autentica a partir do cabecalho `Authorization: Bearer <chave>` ja extraido
 * (ver http/autenticacao.ts). Verifica, nesta ordem: chave existe pelo hash,
 * chave nao revogada, sistema comercial ativo - e atualiza `ultimo_uso_em`
 * em caso de sucesso (nunca em caso de falha, para nao vazar, por tempo de
 * resposta, se uma chave invalida "quase" existe).
 */
export async function autenticarApiKey(db: PgLike, chaveApresentada: string): Promise<ResultadoAutenticacao> {
  const chaveHash = hashApiKey(chaveApresentada);
  const r = await db.query<{
    id: string;
    sistema_comercial_id: string;
    revogada_em: string | null;
    sistema_situacao: "ativo" | "inativo";
  }>(
    `SELECT ak.id, ak.sistema_comercial_id, ak.revogada_em, sc.situacao AS sistema_situacao
     FROM api_keys ak
     JOIN sistemas_comerciais sc ON sc.id = ak.sistema_comercial_id
     WHERE ak.chave_hash = $1`,
    [chaveHash],
  );
  const registro = r.rows[0];
  if (!registro) {
    return { sucesso: false, motivo: "chave_nao_encontrada" };
  }
  if (registro.revogada_em !== null) {
    return { sucesso: false, motivo: "chave_revogada" };
  }
  if (registro.sistema_situacao !== "ativo") {
    return { sucesso: false, motivo: "sistema_inativo" };
  }

  await db.query(`UPDATE api_keys SET ultimo_uso_em = now() WHERE id = $1`, [registro.id]);

  return {
    sucesso: true,
    identidade: { sistemaComercialId: registro.sistema_comercial_id, apiKeyId: registro.id },
  };
}
