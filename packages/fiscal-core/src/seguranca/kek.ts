/**
 * Carregamento da KEK (Key Encryption Key) exclusivamente a partir de variaveis de
 * ambiente do backend - nunca do Supabase, nunca do frontend, sem valor padrao.
 *
 * Suporta multiplas versoes de KEK coexistindo (uma variavel por versao) para permitir,
 * no futuro, rotacionar a chave ativa sem perder acesso aos certificados ja cifrados com
 * versoes anteriores - a rotacao em si (gerar nova versao, recifrar DEKs antigas) nao e
 * implementada nesta etapa, apenas a capacidade de identificar e localizar cada versao.
 */
import { TAMANHO_CHAVE_AES_256_BYTES } from "./aesGcm.js";
import { KekInvalidaError, KekVersaoIndisponivelError } from "./erros.js";

export interface ProvedorKek {
  /** Versao e chave da KEK a usar para NOVAS cifragens. */
  obterAtiva(): { versao: number; chave: Buffer };
  /** Chave de uma versao especifica - necessaria para decifrar certificados cifrados no passado. */
  obterPorVersao(versao: number): Buffer;
}

/** Decodifica uma KEK em Base64 e valida rigorosamente que o resultado tem exatos 256 bits. */
export function decodificarKekBase64(valorBase64: string): Buffer {
  if (!valorBase64) {
    throw new KekInvalidaError("valor ausente ou vazio.");
  }
  const chave = Buffer.from(valorBase64, "base64");
  if (chave.length !== TAMANHO_CHAVE_AES_256_BYTES) {
    throw new KekInvalidaError(
      `esperado ${TAMANHO_CHAVE_AES_256_BYTES} bytes apos decodificacao Base64 (256 bits), ` +
        `recebido ${chave.length} bytes.`,
    );
  }
  return chave;
}

const PREFIXO_VARIAVEL_KEK = "FISCAL_KEK_V";
const VARIAVEL_VERSAO_ATIVA = "FISCAL_KEK_VERSAO_ATIVA";

/**
 * Le a(s) KEK(s) de variaveis de ambiente:
 * - FISCAL_KEK_VERSAO_ATIVA: numero da versao usada para novas cifragens.
 * - FISCAL_KEK_V<n>: valor Base64 da KEK da versao <n> (uma variavel por versao).
 *
 * Falha imediatamente (construtivamente, ao criar o provedor) se a versao ativa nao
 * estiver configurada ou tiver tamanho invalido - nao ha nenhum valor padrao em nenhum
 * ambiente, inclusive producao. Outras versoes (necessarias apenas para decifrar
 * certificados antigos apos uma rotacao) sao validadas sob demanda, no primeiro uso.
 */
export function criarProvedorKekDeVariaveisDeAmbiente(
  env: NodeJS.ProcessEnv = process.env,
): ProvedorKek {
  const versaoAtivaTexto = env[VARIAVEL_VERSAO_ATIVA];
  if (!versaoAtivaTexto || !/^\d+$/.test(versaoAtivaTexto)) {
    throw new KekInvalidaError(
      `variavel de ambiente ${VARIAVEL_VERSAO_ATIVA} ausente ou invalida ` +
        `(deve ser um numero inteiro positivo).`,
    );
  }
  const versaoAtiva = Number.parseInt(versaoAtivaTexto, 10);

  const cache = new Map<number, Buffer>();

  function obterPorVersao(versao: number): Buffer {
    const existente = cache.get(versao);
    if (existente) {
      return existente;
    }
    const valor = env[`${PREFIXO_VARIAVEL_KEK}${versao}`];
    if (!valor) {
      throw new KekVersaoIndisponivelError(versao);
    }
    const chave = decodificarKekBase64(valor);
    cache.set(versao, chave);
    return chave;
  }

  // Validacao imediata da versao ativa: falha segura e previsivel na inicializacao do
  // backend, em vez de so na primeira tentativa de cifrar um certificado.
  obterPorVersao(versaoAtiva);

  return {
    obterAtiva: () => ({ versao: versaoAtiva, chave: obterPorVersao(versaoAtiva) }),
    obterPorVersao,
  };
}

/**
 * Provedor com uma unica chave mantida em memoria pelo chamador - uso exclusivo em testes
 * automatizados, sempre com chaves aleatorias temporarias geradas no proprio teste, nunca
 * com uma KEK real.
 */
export function criarProvedorKekComChaveUnica(chave: Buffer, versao = 1): ProvedorKek {
  if (chave.length !== TAMANHO_CHAVE_AES_256_BYTES) {
    throw new KekInvalidaError(
      `esperado ${TAMANHO_CHAVE_AES_256_BYTES} bytes (256 bits), recebido ${chave.length} bytes.`,
    );
  }
  return {
    obterAtiva: () => ({ versao, chave }),
    obterPorVersao: (versaoSolicitada: number) => {
      if (versaoSolicitada !== versao) {
        throw new KekVersaoIndisponivelError(versaoSolicitada);
      }
      return chave;
    },
  };
}
