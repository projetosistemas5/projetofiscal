/**
 * Primitivas de segredo opaco (CSPRNG + hash SHA-256, hash-only) - extraidas de apiKeys.ts
 * (Etapa 6) para serem reaproveitadas tambem pelo token de sessao de configuracao fiscal
 * (Etapa 4.2), sem duplicar a logica de geracao/hash em dois lugares. Comportamento identico
 * ao que apiKeys.ts ja tinha antes desta extracao - apenas passou a chamar esta funcao em vez
 * de ter sua propria copia.
 */
import { randomBytes, createHash } from "node:crypto";

const BYTES_ENTROPIA_PADRAO = 32; // 256 bits

/** Gera um segredo opaco com `prefixo` (ex.: "mf_v1_") seguido de entropia CSPRNG em base64url. */
export function gerarSegredoSeguro(prefixo: string, bytesEntropia = BYTES_ENTROPIA_PADRAO): string {
  return prefixo + randomBytes(bytesEntropia).toString("base64url");
}

/** SHA-256 hex do segredo apresentado - usado como chave de busca (`WHERE ... = $1`), nunca para comparacao byte a byte. */
export function hashSegredo(valor: string): string {
  return createHash("sha256").update(valor, "utf-8").digest("hex");
}
