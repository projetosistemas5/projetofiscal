/**
 * Criptografia envelope de certificados digitais (PFX + senha), conforme decisao ja
 * aprovada em LEVANTAMENTO_TECNICO.md secao 8.1: uma DEK individual por certificado cifra
 * o PFX e a senha com AES-256-GCM; a DEK e cifrada pela KEK ativa do backend.
 *
 * Os nomes dos campos abaixo correspondem exatamente as colunas adicionadas a tabela
 * `certificados` pela migration 0009_portal_configuracao_fiscal.sql:
 *   dek_criptografada, dek_iv, dek_tag_autenticacao, versao_kek,
 *   pfx_iv, pfx_tag_autenticacao, senha_criptografada, senha_iv, senha_tag_autenticacao.
 * `pfxCriptografado` e o conteudo (Base64) a ser gravado no Supabase Storage, no caminho
 * ja previsto na coluna `pfx_criptografado_path` - nao e, em si, uma coluna do banco.
 * Esta etapa nao implementa a persistencia/upload - apenas o formato de saida compativel.
 *
 * AAD (Etapa 3, secao 9): cada um dos 3 textos cifrados (DEK, PFX, senha) e vinculado,
 * via AAD do AES-256-GCM, ao certificadoId + estabelecimentoId + ambiente + tipo de
 * conteudo. Isso faz a descriptografia falhar (FalhaAutenticacaoError) se um texto cifrado
 * valido for copiado para outro registro/coluna - mesmo sendo, isoladamente, uma cifragem
 * valida com a chave certa. `ContextoCertificado` passou a ser obrigatorio nas duas funcoes
 * (mudanca aditiva de assinatura: nenhum dado real foi cifrado com a versao anterior desta
 * funcao ate hoje, entao nao ha nada a tornar irrecuperavel).
 */
import { cifrarAesGcm, decifrarAesGcm, gerarChaveAleatoria, TAMANHO_CHAVE_AES_256_BYTES } from "./aesGcm.js";
import { construirAad } from "./aad.js";
import { DadosCriptografadosInvalidosError } from "./erros.js";
import type { ProvedorKek } from "./kek.js";

export interface CertificadoCriptografado {
  dekCriptografada: string;
  dekIv: string;
  dekTagAutenticacao: string;
  versaoKek: number;
  pfxCriptografado: string;
  pfxIv: string;
  pfxTagAutenticacao: string;
  senhaCriptografada: string;
  senhaIv: string;
  senhaTagAutenticacao: string;
}

export interface CertificadoDecifrado {
  pfx: Buffer;
  senha: string;
}

/** Identifica univocamente, para fins de AAD, a que registro um certificado cifrado pertence. */
export interface ContextoCertificado {
  certificadoId: string;
  estabelecimentoId: string;
  ambiente: "homologacao" | "producao";
}

/** Gera uma DEK (Data Encryption Key) aleatoria de 256 bits para um novo certificado. */
export function gerarDek(): Buffer {
  return gerarChaveAleatoria();
}

function aadDoCertificado(contexto: ContextoCertificado, tipoConteudo: "dek" | "pfx" | "senha"): Buffer {
  return construirAad({
    certificadoId: contexto.certificadoId,
    estabelecimentoId: contexto.estabelecimentoId,
    ambiente: contexto.ambiente,
    tipoConteudo,
  });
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

/**
 * Cifra um PFX e sua senha em envelope: gera uma DEK nova para este certificado, cifra PFX
 * e senha com a DEK usando um IV independente e aleatorio para cada um, e cifra a propria
 * DEK com a KEK ativa no momento (registrando a versao utilizada). Como a DEK e os IVs sao
 * sempre novos, duas cifragens do mesmo conteudo nunca produzem o mesmo resultado. Os 3
 * textos cifrados sao vinculados, via AAD, ao `contexto` informado.
 */
export function criptografarCertificado(
  provedorKek: ProvedorKek,
  contexto: ContextoCertificado,
  pfx: Buffer,
  senha: string,
): CertificadoCriptografado {
  const dek = gerarDek();

  const pfxCifrado = cifrarAesGcm(dek, pfx, aadDoCertificado(contexto, "pfx"));
  const senhaCifrada = cifrarAesGcm(dek, Buffer.from(senha, "utf8"), aadDoCertificado(contexto, "senha"));

  const { versao: versaoKek, chave: kek } = provedorKek.obterAtiva();
  const dekCifrada = cifrarAesGcm(kek, dek, aadDoCertificado(contexto, "dek"));

  return {
    dekCriptografada: paraBase64(dekCifrada.textoCifrado),
    dekIv: paraBase64(dekCifrada.iv),
    dekTagAutenticacao: paraBase64(dekCifrada.tagAutenticacao),
    versaoKek,
    pfxCriptografado: paraBase64(pfxCifrado.textoCifrado),
    pfxIv: paraBase64(pfxCifrado.iv),
    pfxTagAutenticacao: paraBase64(pfxCifrado.tagAutenticacao),
    senhaCriptografada: paraBase64(senhaCifrada.textoCifrado),
    senhaIv: paraBase64(senhaCifrada.iv),
    senhaTagAutenticacao: paraBase64(senhaCifrada.tagAutenticacao),
  };
}

/**
 * Reverte criptografarCertificado: localiza a KEK da versao registrada em `dados.versaoKek`,
 * decifra a DEK e, com ela, o PFX e a senha - sempre conferindo a mesma AAD usada na
 * cifragem (derivada de `contexto`). Qualquer falha de autenticacao (chave incorreta, dado
 * adulterado, ou dado pertencente a outro registro/contexto) ou campo incompleto/malformado
 * interrompe a operacao com erro - nunca ha fallback para outra chave nem retorno parcial.
 */
export function descriptografarCertificado(
  provedorKek: ProvedorKek,
  contexto: ContextoCertificado,
  dados: CertificadoCriptografado,
): CertificadoDecifrado {
  const kek = provedorKek.obterPorVersao(dados.versaoKek);

  const dek = decifrarAesGcm(
    kek,
    {
      textoCifrado: deBase64(dados.dekCriptografada, "dekCriptografada"),
      iv: deBase64(dados.dekIv, "dekIv"),
      tagAutenticacao: deBase64(dados.dekTagAutenticacao, "dekTagAutenticacao"),
    },
    "DEK",
    aadDoCertificado(contexto, "dek"),
  );
  if (dek.length !== TAMANHO_CHAVE_AES_256_BYTES) {
    throw new DadosCriptografadosInvalidosError(
      `DEK decifrada com tamanho inesperado (${dek.length} bytes).`,
    );
  }

  const pfx = decifrarAesGcm(
    dek,
    {
      textoCifrado: deBase64(dados.pfxCriptografado, "pfxCriptografado"),
      iv: deBase64(dados.pfxIv, "pfxIv"),
      tagAutenticacao: deBase64(dados.pfxTagAutenticacao, "pfxTagAutenticacao"),
    },
    "PFX",
    aadDoCertificado(contexto, "pfx"),
  );

  const senhaBuffer = decifrarAesGcm(
    dek,
    {
      textoCifrado: deBase64(dados.senhaCriptografada, "senhaCriptografada"),
      iv: deBase64(dados.senhaIv, "senhaIv"),
      tagAutenticacao: deBase64(dados.senhaTagAutenticacao, "senhaTagAutenticacao"),
    },
    "senha",
    aadDoCertificado(contexto, "senha"),
  );

  return { pfx, senha: senhaBuffer.toString("utf8") };
}
