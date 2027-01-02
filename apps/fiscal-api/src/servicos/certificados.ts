/**
 * Servico de gestao/persistencia de certificados A1 - Etapa 3. Fluxo completo (secao 4):
 * validar -> gerar fingerprint -> gerar DEK -> cifrar PFX/senha -> cifrar DEK com a KEK ->
 * persistir o PFX cifrado no Storage -> persistir os metadados em `certificados`.
 *
 * Fronteira de autorizacao (secao 10): este servico espera que o CHAMADOR ja tenha validado,
 * pelo seu proprio contexto autenticado, que a operacao e permitida para `estabelecimentoId`
 * (API /v1: autorizacoesEstabelecimento.ts; portal: sessao de configuracao fiscal, Etapa 4 em
 * diante). O servico em si nao resolve autorizacao - os dois consumidores futuros (/v1 e
 * /portal) tem mecanismos de autenticacao diferentes (API key vs sessao por link), e misturar
 * um deles aqui acoplaria o servico a um so consumidor. Nunca aceitar, em nenhum chamador,
 * um `estabelecimentoId` vindo direto do corpo/query de uma requisicao sem essa validacao
 * previa - isso continua sendo responsabilidade da camada HTTP (fora do escopo desta etapa).
 *
 * Substituicao segura (secao 6): serializada por certificado_lock_substituicao (advisory lock
 * transacional, chaveado por estabelecimento_id+ambiente) - cobre tanto a troca de um
 * certificado existente quanto o cadastro do primeiro certificado (onde ainda nao ha linha
 * "ativa" para um SELECT...FOR UPDATE travar). O upload para o Storage acontece ANTES da
 * transacao SQL; se a transacao falhar depois, o arquivo enviado fica sem nenhuma linha
 * apontando para ele (compensacao: tentar remover; se a remocao tambem falhar, o erro
 * devolvido identifica o caminho orfao para limpeza manual/por rotina futura - nunca falha
 * silenciosamente).
 */
import { randomUUID } from "node:crypto";
import type { PgLike, PgClientLike } from "@motor-fiscal/database";
import {
  criptografarCertificado,
  descriptografarCertificado,
  validarCertificadoA1,
  type CertificadoCriptografado,
  type ContextoCertificado,
  type ProvedorKek,
  type ResultadoValidacaoCertificadoA1,
} from "@motor-fiscal/fiscal-core";
import { construirCaminhoPfx, type ArmazenamentoCertificados } from "./armazenamentoCertificados.js";

export type Ambiente = "homologacao" | "producao";

export interface SubstituirCertificadoEntrada {
  estabelecimentoId: string;
  ambiente: Ambiente;
  cnpjEstabelecimento: string;
  pfx: Buffer;
  senha: string;
}

export interface CertificadoResumo {
  id: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
  situacao: "ativo" | "substituido" | "revogado";
  fingerprint: string | null;
  validadeInicio: string;
  validadeFim: string;
  criadoEm: string;
}

interface LinhaCertificado {
  id: string;
  estabelecimento_id: string;
  ambiente: Ambiente;
  situacao: "ativo" | "substituido" | "revogado";
  fingerprint: string | null;
  validade_inicio: string;
  validade_fim: string;
  criado_em: string;
}

function paraResumo(linha: LinhaCertificado): CertificadoResumo {
  return {
    id: linha.id,
    estabelecimentoId: linha.estabelecimento_id,
    ambiente: linha.ambiente,
    situacao: linha.situacao,
    fingerprint: linha.fingerprint,
    validadeInicio: linha.validade_inicio,
    validadeFim: linha.validade_fim,
    criadoEm: linha.criado_em,
  };
}

/**
 * Identifica, para limpeza manual/por rotina futura, um arquivo que chegou a ser gravado no
 * Storage mas cuja persistencia dos metadados falhou E cuja tentativa de compensacao
 * (remover o arquivo) tambem falhou. Nunca lancado quando a compensacao funciona - nesse
 * caso o erro original da persistencia e propagado normalmente, sem nenhum arquivo orfao.
 */
export class OrfaoDeArmazenamentoError extends Error {
  constructor(
    public readonly caminho: string,
    public readonly erroOriginal: unknown,
    public readonly erroDeCompensacao: unknown,
  ) {
    const mensagemOriginal = erroOriginal instanceof Error ? erroOriginal.message : String(erroOriginal);
    const mensagemCompensacao =
      erroDeCompensacao instanceof Error ? erroDeCompensacao.message : String(erroDeCompensacao);
    super(
      `Arquivo orfao no Storage em "${caminho}": a persistencia dos metadados falhou ` +
        `(${mensagemOriginal}) e a compensacao (remover o arquivo) tambem falhou ` +
        `(${mensagemCompensacao}). Este caminho precisa de limpeza manual ou por uma rotina futura.`,
    );
    this.name = "OrfaoDeArmazenamentoError";
  }
}

async function persistirNovoCertificadoAtivo(
  db: PgLike,
  novoCertificadoId: string,
  entrada: SubstituirCertificadoEntrada,
  validacao: ResultadoValidacaoCertificadoA1,
  cifrado: CertificadoCriptografado,
  caminhoStorage: string,
): Promise<CertificadoResumo> {
  const client: PgClientLike = await db.connect();
  try {
    await client.query("BEGIN");

    // Serializa QUALQUER substituicao (inclusive a primeira, sem linha 'ativa' previa) para
    // este par estabelecimento+ambiente - liberado automaticamente no COMMIT/ROLLBACK.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `certificado-substituicao:${entrada.estabelecimentoId}:${entrada.ambiente}`,
    ]);

    const ativoAtual = await client.query<{ id: string }>(
      `SELECT id FROM certificados WHERE estabelecimento_id = $1 AND ambiente = $2 AND situacao = 'ativo'`,
      [entrada.estabelecimentoId, entrada.ambiente],
    );
    if (ativoAtual.rows.length > 0) {
      await client.query(`UPDATE certificados SET situacao = 'substituido' WHERE id = $1`, [
        ativoAtual.rows[0].id,
      ]);
    }

    const inserido = await client.query<LinhaCertificado>(
      `INSERT INTO certificados (
         id, estabelecimento_id, ambiente, situacao, fingerprint,
         pfx_criptografado_path, validade_inicio, validade_fim,
         dek_criptografada, dek_iv, dek_tag_autenticacao, versao_kek,
         pfx_iv, pfx_tag_autenticacao, senha_criptografada, senha_iv, senha_tag_autenticacao
       ) VALUES (
         $1, $2, $3, 'ativo', $4,
         $5, $6, $7,
         $8, $9, $10, $11,
         $12, $13, $14, $15, $16
       )
       RETURNING id, estabelecimento_id, ambiente, situacao, fingerprint, validade_inicio, validade_fim, criado_em`,
      [
        novoCertificadoId,
        entrada.estabelecimentoId,
        entrada.ambiente,
        validacao.fingerprint,
        caminhoStorage,
        validacao.validadeInicio,
        validacao.validadeFim,
        cifrado.dekCriptografada,
        cifrado.dekIv,
        cifrado.dekTagAutenticacao,
        cifrado.versaoKek,
        cifrado.pfxIv,
        cifrado.pfxTagAutenticacao,
        cifrado.senhaCriptografada,
        cifrado.senhaIv,
        cifrado.senhaTagAutenticacao,
      ],
    );

    await client.query("COMMIT");
    return paraResumo(inserido.rows[0]);
  } catch (erro) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

/**
 * Fluxo completo de cadastro/substituicao de certificado (secoes 3, 4 e 6). O certificado
 * anterior (se existir) so e marcado como 'substituido' dentro da MESMA transacao que insere
 * o novo - se qualquer etapa anterior falhar (validacao, criptografia, upload), o anterior
 * nunca e tocado.
 */
export async function substituirCertificado(
  db: PgLike,
  armazenamento: ArmazenamentoCertificados,
  provedorKek: ProvedorKek,
  entrada: SubstituirCertificadoEntrada,
): Promise<CertificadoResumo> {
  // 1-3. Validar o PFX e extrair fingerprint/validade/CNPJ - puro, sem efeito colateral.
  const validacao = validarCertificadoA1(entrada.pfx, entrada.senha, {
    cnpjEsperado: entrada.cnpjEstabelecimento,
  });

  // O id e gerado ANTES de cifrar/persistir: vira ao mesmo tempo o AAD (vincula o texto
  // cifrado a este registro), o nome do arquivo no Storage e o id da linha inserida.
  const novoCertificadoId = randomUUID();
  const contexto: ContextoCertificado = {
    certificadoId: novoCertificadoId,
    estabelecimentoId: entrada.estabelecimentoId,
    ambiente: entrada.ambiente,
  };

  // 4-6. Gerar DEK, cifrar PFX/senha, cifrar a DEK com a KEK ativa - puro, em memoria.
  const cifrado = criptografarCertificado(provedorKek, contexto, entrada.pfx, entrada.senha);

  // 7. Upload do PFX cifrado para um caminho novo, ainda nao referenciado por nenhuma linha.
  const caminhoStorage = construirCaminhoPfx(novoCertificadoId);
  await armazenamento.salvar(caminhoStorage, Buffer.from(cifrado.pfxCriptografado, "base64"));

  // 8. Persistir os metadados, trocando o certificado ativo atomicamente.
  try {
    return await persistirNovoCertificadoAtivo(db, novoCertificadoId, entrada, validacao, cifrado, caminhoStorage);
  } catch (erroPersistencia) {
    try {
      await armazenamento.remover(caminhoStorage);
    } catch (erroCompensacao) {
      throw new OrfaoDeArmazenamentoError(caminhoStorage, erroPersistencia, erroCompensacao);
    }
    throw erroPersistencia;
  }
}

/** Certificado ativo do estabelecimento no ambiente informado, ou null se nao houver nenhum. */
export async function consultarCertificadoAtivo(
  db: PgLike,
  estabelecimentoId: string,
  ambiente: Ambiente,
): Promise<CertificadoResumo | null> {
  const resultado = await db.query<LinhaCertificado>(
    `SELECT id, estabelecimento_id, ambiente, situacao, fingerprint, validade_inicio, validade_fim, criado_em
       FROM certificados
      WHERE estabelecimento_id = $1 AND ambiente = $2 AND situacao = 'ativo'`,
    [estabelecimentoId, ambiente],
  );
  return resultado.rows[0] ? paraResumo(resultado.rows[0]) : null;
}

interface LinhaCertificadoCriptografado extends LinhaCertificado {
  pfx_criptografado_path: string;
  dek_criptografada: string;
  dek_iv: string;
  dek_tag_autenticacao: string;
  versao_kek: number;
  pfx_iv: string;
  pfx_tag_autenticacao: string;
  senha_criptografada: string;
  senha_iv: string;
  senha_tag_autenticacao: string;
}

/**
 * Recupera e descriptografa o certificado ativo - uso exclusivo do backend fiscal autorizado
 * (nunca exposto a um endpoint que devolva o resultado ao cliente). Usado, no futuro, pelo
 * fluxo de assinatura/transmissao real (fora do escopo desta etapa).
 */
export async function obterCertificadoAtivoDecifrado(
  db: PgLike,
  armazenamento: ArmazenamentoCertificados,
  provedorKek: ProvedorKek,
  estabelecimentoId: string,
  ambiente: Ambiente,
): Promise<{ pfx: Buffer; senha: string; resumo: CertificadoResumo } | null> {
  const resultado = await db.query<LinhaCertificadoCriptografado>(
    `SELECT id, estabelecimento_id, ambiente, situacao, fingerprint, validade_inicio, validade_fim, criado_em,
            pfx_criptografado_path, dek_criptografada, dek_iv, dek_tag_autenticacao, versao_kek,
            pfx_iv, pfx_tag_autenticacao, senha_criptografada, senha_iv, senha_tag_autenticacao
       FROM certificados
      WHERE estabelecimento_id = $1 AND ambiente = $2 AND situacao = 'ativo'`,
    [estabelecimentoId, ambiente],
  );
  const linha = resultado.rows[0];
  if (!linha) {
    return null;
  }

  const pfxCifradoBytes = await armazenamento.ler(linha.pfx_criptografado_path);
  const contexto: ContextoCertificado = {
    certificadoId: linha.id,
    estabelecimentoId: linha.estabelecimento_id,
    ambiente: linha.ambiente,
  };
  const dados: CertificadoCriptografado = {
    dekCriptografada: linha.dek_criptografada,
    dekIv: linha.dek_iv,
    dekTagAutenticacao: linha.dek_tag_autenticacao,
    versaoKek: linha.versao_kek,
    pfxCriptografado: pfxCifradoBytes.toString("base64"),
    pfxIv: linha.pfx_iv,
    pfxTagAutenticacao: linha.pfx_tag_autenticacao,
    senhaCriptografada: linha.senha_criptografada,
    senhaIv: linha.senha_iv,
    senhaTagAutenticacao: linha.senha_tag_autenticacao,
  };

  const decifrado = descriptografarCertificado(provedorKek, contexto, dados);
  return { pfx: decifrado.pfx, senha: decifrado.senha, resumo: paraResumo(linha) };
}
