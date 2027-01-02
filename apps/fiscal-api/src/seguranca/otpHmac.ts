/**
 * Segredo HMAC (pepper) do codigo OTP do portal de configuracao fiscal (Etapa 4.3.1) - mesmo
 * padrao de versionamento e validacao de packages/fiscal-core/src/seguranca/kek.ts, mas um
 * segredo DIFERENTE e com proposito DIFERENTE: nunca cifra/decifra nada (isso continua sendo
 * so responsabilidade da KEK/cifrarSegredoEnvelope) - so autentica o HMAC-SHA-256 do codigo de
 * 6 digitos gravado em codigos_verificacao_identidade.codigo_hash (migration 0009), nunca o
 * SHA-256 simples usado por token_hash/token_trabalho_hash/api_keys.chave_hash (esses
 * continuam em segredosSeguros.ts, sem pepper) - um codigo de 6 digitos tem baixa entropia por
 * si so (1.000.000 de combinacoes), por isso exige um segredo adicional que so o backend
 * conhece para impedir forca bruta OFFLINE contra um eventual dump do banco (sem o pepper,
 * quem tivesse o dump poderia testar as 10^6 combinacoes em milissegundos); um token CSPRNG de
 * 256 bits ja tem entropia suficiente sem precisar de pepper.
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export class OtpHmacInvalidoError extends Error {
  constructor(motivo: string) {
    super(`Segredo HMAC do OTP invalido: ${motivo}`);
    this.name = "OtpHmacInvalidoError";
  }
}

export class OtpHmacVersaoIndisponivelError extends Error {
  constructor(versao: number) {
    super(`Segredo HMAC do OTP versao ${versao} nao esta configurado neste ambiente.`);
    this.name = "OtpHmacVersaoIndisponivelError";
  }
}

export interface ProvedorOtpHmac {
  /** Versao e segredo a usar para gerar e assinar NOVOS codigos. */
  obterAtivo(): { versao: number; segredo: Buffer };
  /** Segredo de uma versao especifica - necessario para validar codigos gerados no passado (rotacao). */
  obterPorVersao(versao: number): Buffer;
}

const PREFIXO_VARIAVEL = "FISCAL_OTP_HMAC_V";
const VARIAVEL_VERSAO_ATIVA = "FISCAL_OTP_HMAC_VERSAO_ATIVA";
const TAMANHO_MINIMO_BYTES = 32; // 256 bits - mesmo piso de entropia exigido da KEK.

function decodificarSegredoBase64(valorBase64: string): Buffer {
  if (!valorBase64) {
    throw new OtpHmacInvalidoError("valor ausente ou vazio.");
  }
  const segredo = Buffer.from(valorBase64, "base64");
  if (segredo.length < TAMANHO_MINIMO_BYTES) {
    throw new OtpHmacInvalidoError(
      `esperado no minimo ${TAMANHO_MINIMO_BYTES} bytes apos decodificacao Base64 (256 bits), ` +
        `recebido ${segredo.length} bytes.`,
    );
  }
  return segredo;
}

/**
 * Le o(s) segredo(s) de variaveis de ambiente:
 * - FISCAL_OTP_HMAC_VERSAO_ATIVA: numero da versao usada para assinar NOVOS codigos.
 * - FISCAL_OTP_HMAC_V<n>: valor Base64 do segredo da versao <n> (uma variavel por versao).
 *
 * Falha imediatamente (construtivamente, ao criar o provedor) se a versao ativa nao estiver
 * configurada ou tiver tamanho invalido - sem valor padrao em nenhum ambiente, inclusive
 * producao.
 */
export function criarProvedorOtpHmacDeVariaveisDeAmbiente(
  env: NodeJS.ProcessEnv = process.env,
): ProvedorOtpHmac {
  const versaoAtivaTexto = env[VARIAVEL_VERSAO_ATIVA];
  if (!versaoAtivaTexto || !/^\d+$/.test(versaoAtivaTexto)) {
    throw new OtpHmacInvalidoError(
      `variavel de ambiente ${VARIAVEL_VERSAO_ATIVA} ausente ou invalida ` +
        `(deve ser um numero inteiro positivo).`,
    );
  }
  const versaoAtiva = Number.parseInt(versaoAtivaTexto, 10);

  const cache = new Map<number, Buffer>();

  function obterPorVersao(versao: number): Buffer {
    const existente = cache.get(versao);
    if (existente) return existente;
    const valor = env[`${PREFIXO_VARIAVEL}${versao}`];
    if (!valor) {
      throw new OtpHmacVersaoIndisponivelError(versao);
    }
    const segredo = decodificarSegredoBase64(valor);
    cache.set(versao, segredo);
    return segredo;
  }

  // Validacao imediata da versao ativa - falha segura e previsivel na inicializacao.
  obterPorVersao(versaoAtiva);

  return {
    obterAtivo: () => ({ versao: versaoAtiva, segredo: obterPorVersao(versaoAtiva) }),
    obterPorVersao,
  };
}

/** Uso exclusivo em testes automatizados - nunca com segredo real. */
export function criarProvedorOtpHmacComSegredoUnico(segredo: Buffer, versao = 1): ProvedorOtpHmac {
  if (segredo.length < TAMANHO_MINIMO_BYTES) {
    throw new OtpHmacInvalidoError(
      `esperado no minimo ${TAMANHO_MINIMO_BYTES} bytes, recebido ${segredo.length} bytes.`,
    );
  }
  return {
    obterAtivo: () => ({ versao, segredo }),
    obterPorVersao: (versaoSolicitada: number) => {
      if (versaoSolicitada !== versao) {
        throw new OtpHmacVersaoIndisponivelError(versaoSolicitada);
      }
      return segredo;
    },
  };
}

/** Codigo de 6 digitos com CSPRNG (node:crypto randomInt) - nunca Math.random. */
export function gerarCodigoOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** HMAC-SHA-256 hex do codigo de 6 digitos com o segredo da versao indicada. */
export function hashCodigoOtp(provedor: ProvedorOtpHmac, versao: number, codigo: string): string {
  const segredo = provedor.obterPorVersao(versao);
  return createHmac("sha256", segredo).update(codigo, "utf-8").digest("hex");
}

/**
 * Comparacao em tempo constante entre dois hashes ja calculados - defesa em profundidade
 * (o pepper + o limite de 5 tentativas ja sao a protecao primaria contra forca bruta; isto
 * so evita que uma eventual diferenca de tempo na comparacao do hash vaze informacao extra).
 */
export function compararHashCodigoOtp(hashA: string, hashB: string): boolean {
  const bufA = Buffer.from(hashA, "hex");
  const bufB = Buffer.from(hashB, "hex");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
