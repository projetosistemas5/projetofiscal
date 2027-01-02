/**
 * Servico de gestao de CSC (Codigo de Seguranca do Contribuinte) por estabelecimento e
 * ambiente - Etapa 3, secao 7. NUNCA confundir com certificado digital (certificados.ts):
 * CSC e um segredo curto usado para compor o hash do QR Code da NFC-e, nao um par
 * chave/certificado X.509.
 *
 * Protecao criptografica (secao 7, "examine se a estrutura existente oferece campos
 * adequados"): a tabela `csc_historico` (migration 0001) ja tem uma unica coluna
 * `csc_criptografado text NOT NULL` - pensada, ja na migration original, para guardar algo
 * cifrado, nao um hash. Diferente do PFX (grande, vai para o Storage, precisa de varias
 * colunas de metadados porque certificados.ts tambem grava fingerprint/validade/situacao
 * ao lado), o CSC e uma string curta: cabe inteiro, cifrado, numa unica coluna de texto.
 * Por isso este servico serializa o envelope inteiro (DEK cifrada + IV + tag + versao da KEK
 * + conteudo cifrado + IV + tag - ver segredoEnvelope.ts) como UM JSON dentro da coluna
 * existente, em vez de propor novas colunas: a estrutura existente already e adequada, e
 * criar colunas extras so para espelhar certificados.ts seria complexidade sem necessidade
 * tecnica concreta (nenhuma migration proposta para isto).
 *
 * Limite de "no maximo 2 CSC ativos" (achado F10, ja documentado na migration 0001 como
 * regra de aplicacao, nao constraint de banco): aplicado aqui via SELECT ... FOR UPDATE +
 * contagem, dentro da mesma transacao do INSERT - nunca uma verificacao solta antes, sem
 * lock (o que permitiria duas requisicoes concorrentes passarem da contagem ao mesmo tempo).
 */
import type { PgLike, PgClientLike } from "@motor-fiscal/database";
import { cifrarSegredoEnvelope, decifrarSegredoEnvelope, type EnvelopeCifrado, type ProvedorKek } from "@motor-fiscal/fiscal-core";

export type Ambiente = "homologacao" | "producao";

const LIMITE_CSC_ATIVOS = 2;

export class LimiteCscAtivosError extends Error {
  constructor(estabelecimentoId: string, ambiente: Ambiente) {
    super(
      `Estabelecimento ${estabelecimentoId} (${ambiente}) ja possui ${LIMITE_CSC_ATIVOS} CSC ativos - ` +
        `revogue um CSC existente antes de cadastrar outro.`,
    );
    this.name = "LimiteCscAtivosError";
  }
}

export class CscNaoEncontradoError extends Error {
  constructor(id: string) {
    super(`CSC nao encontrado (id: ${id}).`);
    this.name = "CscNaoEncontradoError";
  }
}

export interface CadastrarCscEntrada {
  estabelecimentoId: string;
  ambiente: Ambiente;
  identificadorCsc: string;
  csc: string;
}

export interface CscResumo {
  id: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
  identificadorCsc: string;
  status: "ativo" | "revogado";
  dataAtivacao: string;
  dataRevogacao: string | null;
}

interface LinhaCsc {
  id: string;
  estabelecimento_id: string;
  ambiente: Ambiente;
  identificador_csc: string;
  status: "ativo" | "revogado";
  data_ativacao: string;
  data_revogacao: string | null;
}

function paraResumo(linha: LinhaCsc): CscResumo {
  return {
    id: linha.id,
    estabelecimentoId: linha.estabelecimento_id,
    ambiente: linha.ambiente,
    identificadorCsc: linha.identificador_csc,
    status: linha.status,
    dataAtivacao: linha.data_ativacao,
    dataRevogacao: linha.data_revogacao,
  };
}

// "tipoSegredo: csc" nao e necessario para o caso de uso atual (segredoEnvelope.ts so e usado
// por este servico hoje), mas e mantido aqui, no nivel do chamador, como defesa em profundidade:
// se um dia outro tipo de segredo passar a reusar segredoEnvelope.ts com um contexto que
// coincida nos MESMOS nomes de campo (estabelecimentoId/ambiente/id), esse discriminador evita
// que um envelope cifrado de um tipo seja aceito como se fosse do outro. Nao altera
// segredoEnvelope.ts nem o formato JSON ja armazenado em csc_criptografado (campo adicional de
// contexto, nao de armazenamento).
function contextoAad(cscId: string, estabelecimentoId: string, ambiente: Ambiente): Record<string, string> {
  return { tipoSegredo: "csc", cscId, estabelecimentoId, ambiente };
}

/** Cadastra um novo CSC ativo, respeitando o limite de CSC ativos simultaneos por estabelecimento+ambiente. */
export async function cadastrarCsc(
  db: PgLike,
  provedorKek: ProvedorKek,
  entrada: CadastrarCscEntrada,
): Promise<CscResumo> {
  const client: PgClientLike = await db.connect();
  try {
    await client.query("BEGIN");

    // Serializa cadastros concorrentes do mesmo estabelecimento+ambiente - sem isto, duas
    // requisicoes poderiam contar "1 ativo" cada uma e as duas inserirem, violando o limite.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `csc-cadastro:${entrada.estabelecimentoId}:${entrada.ambiente}`,
    ]);

    const ativos = await client.query<{ id: string }>(
      `SELECT id FROM csc_historico WHERE estabelecimento_id = $1 AND ambiente = $2 AND status = 'ativo' FOR UPDATE`,
      [entrada.estabelecimentoId, entrada.ambiente],
    );
    if (ativos.rows.length >= LIMITE_CSC_ATIVOS) {
      throw new LimiteCscAtivosError(entrada.estabelecimentoId, entrada.ambiente);
    }

    // O id e gerado antes de cifrar para poder entrar no AAD do envelope (vincula o
    // conteudo cifrado a este registro especifico).
    const idGerado = (
      await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)
    ).rows[0].id;

    const envelope = cifrarSegredoEnvelope(
      provedorKek,
      contextoAad(idGerado, entrada.estabelecimentoId, entrada.ambiente),
      Buffer.from(entrada.csc, "utf8"),
    );

    const inserido = await client.query<LinhaCsc>(
      `INSERT INTO csc_historico (id, estabelecimento_id, ambiente, identificador_csc, csc_criptografado)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, estabelecimento_id, ambiente, identificador_csc, status, data_ativacao, data_revogacao`,
      [idGerado, entrada.estabelecimentoId, entrada.ambiente, entrada.identificadorCsc, JSON.stringify(envelope)],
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

/** Lista os CSC de um estabelecimento+ambiente - NUNCA inclui o valor do CSC, nem mascarado. */
export async function listarCsc(db: PgLike, estabelecimentoId: string, ambiente: Ambiente): Promise<CscResumo[]> {
  const resultado = await db.query<LinhaCsc>(
    `SELECT id, estabelecimento_id, ambiente, identificador_csc, status, data_ativacao, data_revogacao
       FROM csc_historico
      WHERE estabelecimento_id = $1 AND ambiente = $2
      ORDER BY data_ativacao DESC`,
    [estabelecimentoId, ambiente],
  );
  return resultado.rows.map(paraResumo);
}

/** Revoga um CSC especifico (nunca exclui a linha - preserva historico). */
export async function revogarCsc(db: PgLike, cscId: string): Promise<CscResumo> {
  const resultado = await db.query<LinhaCsc>(
    `UPDATE csc_historico
        SET status = 'revogado', data_revogacao = now()
      WHERE id = $1 AND status = 'ativo'
      RETURNING id, estabelecimento_id, ambiente, identificador_csc, status, data_ativacao, data_revogacao`,
    [cscId],
  );
  if (resultado.rows.length === 0) {
    throw new CscNaoEncontradoError(cscId);
  }
  return paraResumo(resultado.rows[0]);
}

interface LinhaCscCriptografada extends LinhaCsc {
  csc_criptografado: string;
}

/** Decifra o CSC ativo mais recente - uso exclusivo do backend fiscal (composicao do QR Code na emissao real). */
export async function obterCscAtivoDecifrado(
  db: PgLike,
  provedorKek: ProvedorKek,
  estabelecimentoId: string,
  ambiente: Ambiente,
): Promise<{ csc: string; resumo: CscResumo } | null> {
  const resultado = await db.query<LinhaCscCriptografada>(
    `SELECT id, estabelecimento_id, ambiente, identificador_csc, status, data_ativacao, data_revogacao, csc_criptografado
       FROM csc_historico
      WHERE estabelecimento_id = $1 AND ambiente = $2 AND status = 'ativo'
      ORDER BY data_ativacao DESC
      LIMIT 1`,
    [estabelecimentoId, ambiente],
  );
  const linha = resultado.rows[0];
  if (!linha) {
    return null;
  }

  const envelope: EnvelopeCifrado = JSON.parse(linha.csc_criptografado);
  const cscBuffer = decifrarSegredoEnvelope(
    provedorKek,
    contextoAad(linha.id, linha.estabelecimento_id, linha.ambiente),
    envelope,
  );
  return { csc: cscBuffer.toString("utf8"), resumo: paraResumo(linha) };
}
