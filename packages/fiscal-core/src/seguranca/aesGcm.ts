/**
 * Primitiva generica de cifragem simetrica autenticada (AES-256-GCM), via node:crypto.
 * Nao implementa nenhuma logica propria de criptografia - apenas orquestra a API nativa
 * do Node com validacoes de tamanho e um IV novo e aleatorio a cada chamada.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { DadosCriptografadosInvalidosError, FalhaAutenticacaoError } from "./erros.js";

export const TAMANHO_CHAVE_AES_256_BYTES = 32;
export const TAMANHO_IV_GCM_BYTES = 12;
export const TAMANHO_TAG_AUTENTICACAO_BYTES = 16;

export interface ResultadoCifragemAesGcm {
  textoCifrado: Buffer;
  iv: Buffer;
  tagAutenticacao: Buffer;
}

function validarChave(chave: Buffer, campo: string): void {
  if (chave.length !== TAMANHO_CHAVE_AES_256_BYTES) {
    throw new DadosCriptografadosInvalidosError(
      `${campo} deve ter ${TAMANHO_CHAVE_AES_256_BYTES} bytes (recebido: ${chave.length} bytes).`,
    );
  }
}

/** Gera uma chave aleatoria de 256 bits (usada como DEK - Data Encryption Key). */
export function gerarChaveAleatoria(): Buffer {
  return randomBytes(TAMANHO_CHAVE_AES_256_BYTES);
}

/**
 * Cifra `textoPlano` com AES-256-GCM usando um IV novo e aleatorio, nunca reutilizado entre
 * chamadas. `aad` (Additional Authenticated Data), quando informado, e autenticado junto com
 * o texto cifrado mas NUNCA cifrado nem incluido no resultado - a mesma `aad` precisa ser
 * informada de volta em decifrarAesGcm, ou a verificacao falha. Serve para vincular o texto
 * cifrado a um contexto externo (ex.: a qual registro/coluna ele pertence), detectando a
 * troca de um texto cifrado valido entre dois contextos diferentes.
 */
export function cifrarAesGcm(
  chave: Buffer,
  textoPlano: Buffer,
  aad?: Buffer,
): ResultadoCifragemAesGcm {
  validarChave(chave, "chave de cifragem");
  const iv = randomBytes(TAMANHO_IV_GCM_BYTES);
  const cipher = createCipheriv("aes-256-gcm", chave, iv);
  if (aad) {
    cipher.setAAD(aad);
  }
  const textoCifrado = Buffer.concat([cipher.update(textoPlano), cipher.final()]);
  const tagAutenticacao = cipher.getAuthTag();
  return { textoCifrado, iv, tagAutenticacao };
}

/**
 * Decifra um resultado de cifrarAesGcm, verificando a tag de autenticacao antes de devolver
 * qualquer byte. Se a tag nao bater (chave incorreta, dado adulterado, ou `aad` diferente da
 * usada na cifragem) ou os tamanhos informados forem invalidos, lanca um erro seguro (sem
 * expor chave, texto cifrado ou texto plano) - nunca ha um fallback silencioso que devolva
 * dado parcial ou incorreto. `contexto` identifica o que estava sendo decifrado (ex.: "PFX",
 * "senha", "DEK") apenas para facilitar diagnostico, sem incluir nenhum valor sensivel.
 */
export function decifrarAesGcm(
  chave: Buffer,
  dados: ResultadoCifragemAesGcm,
  contexto: string,
  aad?: Buffer,
): Buffer {
  validarChave(chave, "chave de decifragem");
  if (dados.iv.length !== TAMANHO_IV_GCM_BYTES) {
    throw new DadosCriptografadosInvalidosError(
      `IV deve ter ${TAMANHO_IV_GCM_BYTES} bytes (recebido: ${dados.iv.length} bytes) [${contexto}].`,
    );
  }
  if (dados.tagAutenticacao.length !== TAMANHO_TAG_AUTENTICACAO_BYTES) {
    throw new DadosCriptografadosInvalidosError(
      `Tag de autenticacao deve ter ${TAMANHO_TAG_AUTENTICACAO_BYTES} bytes ` +
        `(recebido: ${dados.tagAutenticacao.length} bytes) [${contexto}].`,
    );
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", chave, dados.iv);
    if (aad) {
      decipher.setAAD(aad);
    }
    decipher.setAuthTag(dados.tagAutenticacao);
    return Buffer.concat([decipher.update(dados.textoCifrado), decipher.final()]);
  } catch {
    // Node lanca aqui tanto para tag invalida quanto para texto cifrado corrompido -
    // em ambos os casos o tratamento correto e o mesmo: falhar sem tentar outra chave.
    throw new FalhaAutenticacaoError(contexto);
  }
}
