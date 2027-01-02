/**
 * Criptografia envelope generica para UM segredo simples (ex.: CSC) - mesma estrategia de
 * certificadoCripto.ts (DEK individual cifrada pela KEK ativa), mas para um unico payload em
 * vez de PFX+senha. Reutiliza exclusivamente as primitivas da Etapa 2 (aesGcm.ts, kek.ts) -
 * nenhuma logica nova de AES-GCM ou de gestao de KEK.
 *
 * Pensado para ser serializado inteiro (JSON.stringify) num unico campo de texto existente,
 * quando o segredo protegido for pequeno o suficiente para isso (ver uso em csc.ts) - ao
 * contrario do PFX, que e grande demais para caber numa coluna e por isso vai para o Storage.
 */
import { cifrarAesGcm, decifrarAesGcm, gerarChaveAleatoria, TAMANHO_CHAVE_AES_256_BYTES } from "./aesGcm.js";
import { construirAad } from "./aad.js";
import { DadosCriptografadosInvalidosError } from "./erros.js";
import type { ProvedorKek } from "./kek.js";

export interface EnvelopeCifrado {
  dekCriptografada: string;
  dekIv: string;
  dekTagAutenticacao: string;
  versaoKek: number;
  conteudoCriptografado: string;
  conteudoIv: string;
  conteudoTagAutenticacao: string;
}

function paraBase64(buffer: Buffer): string {
  return buffer.toString("base64");
}

function deBase64(valor: string, campo: string): Buffer {
  if (!valor) {
    throw new DadosCriptografadosInvalidosError(`campo obrigatorio ausente: ${campo}.`);
  }
  return Buffer.from(valor, "base64");
}

/** Cifra `conteudo` em envelope (DEK nova + KEK ativa), vinculado via AAD ao `contexto` informado. */
export function cifrarSegredoEnvelope(
  provedorKek: ProvedorKek,
  contexto: Record<string, string>,
  conteudo: Buffer,
): EnvelopeCifrado {
  const dek = gerarChaveAleatoria();
  const aadConteudo = construirAad({ ...contexto, tipoConteudo: "conteudo" });
  const aadDek = construirAad({ ...contexto, tipoConteudo: "dek" });

  const conteudoCifrado = cifrarAesGcm(dek, conteudo, aadConteudo);
  const { versao: versaoKek, chave: kek } = provedorKek.obterAtiva();
  const dekCifrada = cifrarAesGcm(kek, dek, aadDek);

  return {
    dekCriptografada: paraBase64(dekCifrada.textoCifrado),
    dekIv: paraBase64(dekCifrada.iv),
    dekTagAutenticacao: paraBase64(dekCifrada.tagAutenticacao),
    versaoKek,
    conteudoCriptografado: paraBase64(conteudoCifrado.textoCifrado),
    conteudoIv: paraBase64(conteudoCifrado.iv),
    conteudoTagAutenticacao: paraBase64(conteudoCifrado.tagAutenticacao),
  };
}

/** Reverte cifrarSegredoEnvelope, conferindo a mesma AAD (derivada do `contexto`) usada na cifragem. */
export function decifrarSegredoEnvelope(
  provedorKek: ProvedorKek,
  contexto: Record<string, string>,
  dados: EnvelopeCifrado,
): Buffer {
  const aadConteudo = construirAad({ ...contexto, tipoConteudo: "conteudo" });
  const aadDek = construirAad({ ...contexto, tipoConteudo: "dek" });

  const kek = provedorKek.obterPorVersao(dados.versaoKek);
  const dek = decifrarAesGcm(
    kek,
    {
      textoCifrado: deBase64(dados.dekCriptografada, "dekCriptografada"),
      iv: deBase64(dados.dekIv, "dekIv"),
      tagAutenticacao: deBase64(dados.dekTagAutenticacao, "dekTagAutenticacao"),
    },
    "DEK",
    aadDek,
  );
  if (dek.length !== TAMANHO_CHAVE_AES_256_BYTES) {
    throw new DadosCriptografadosInvalidosError(
      `DEK decifrada com tamanho inesperado (${dek.length} bytes).`,
    );
  }

  return decifrarAesGcm(
    dek,
    {
      textoCifrado: deBase64(dados.conteudoCriptografado, "conteudoCriptografado"),
      iv: deBase64(dados.conteudoIv, "conteudoIv"),
      tagAutenticacao: deBase64(dados.conteudoTagAutenticacao, "conteudoTagAutenticacao"),
    },
    "conteudo",
    aadConteudo,
  );
}
