/**
 * Sessoes de configuracao fiscal por link seguro (Etapa 4.2 - API de integracao /v1,
 * runtime operacional). Usa a estrutura de banco ja aplicada pela migration 0009
 * (sessoes_configuracao_fiscal/eventos_sessao_configuracao_fiscal) e a migration 0010
 * (idempotencia_sessoes_configuracao_fiscal) - nenhuma regra nova de autorizacao e
 * reimplementada aqui (isso e responsabilidade exclusiva de autorizarOperacaoHttp,
 * chamado pela camada HTTP ANTES de qualquer funcao deste arquivo).
 *
 * Idempotencia de POST .../sessoes (round de revisao do plano, "Idempotency-Key"):
 * - Chave obrigatoria, escopada por sistema_comercial_id (nunca compartilhada entre
 *   sistemas comerciais diferentes, mesmo que a string seja identica).
 * - A RESPOSTA ORIGINAL inteira (incluindo o link, que nunca pode ser reconstruido depois
 *   porque so o hash do token e persistido) fica guardada cifrada em envelope
 *   (cifrarSegredoEnvelope/decifrarSegredoEnvelope, mesma KEK ja usada por
 *   certificados.ts/csc.ts) - nunca em texto puro.
 * - Dois advisory locks TRANSACIONAIS, sempre nesta ordem (nunca invertida, para nunca
 *   haver deadlock entre os dois): (1) por sistema_comercial_id+chaveIdempotencia - serializa
 *   repeticoes da MESMA solicitacao logica; (2) por estabelecimentoId+ambiente - serializa
 *   solicitacoes DIFERENTES (chaves diferentes) que tentariam criar duas sessoes vivas ao
 *   mesmo tempo para o mesmo estabelecimento. Liberados automaticamente no COMMIT/ROLLBACK.
 * - Como a insercao do registro de idempotencia acontece NA MESMA transacao que cria a
 *   sessao, nao existe estado parcial visivel a outra conexao: o registro ou nao existe
 *   (nunca tentado, ou tentativa que falhou/foi revertida) ou existe completo (sucesso
 *   integralmente confirmado) - por isso nao ha necessidade de um campo de "situacao"
 *   intermediaria (em_processamento/falha) na tabela de idempotencia.
 */
import { randomUUID } from "node:crypto";
import type { PgLike, PgClientLike } from "@motor-fiscal/database";
import {
  cifrarSegredoEnvelope,
  decifrarSegredoEnvelope,
  type EnvelopeCifrado,
  type ProvedorKek,
} from "@motor-fiscal/fiscal-core";
import { gerarSegredoSeguro, hashSegredo } from "../seguranca/segredosSeguros.js";

export type Ambiente = "homologacao" | "producao";

/** Formato aceito, documentado (Etapa 4.2, revisao 2): 1-255 caracteres ASCII "seguros para URL". */
const RE_CHAVE_IDEMPOTENCIA = /^[A-Za-z0-9_.:-]{1,255}$/;

const PREFIXO_TOKEN_SESSAO = "mf_cfg_";
const VALIDADE_SESSAO_HORAS = 48;
const RETENCAO_IDEMPOTENCIA_HORAS = 24;

export class ChaveIdempotenciaInvalidaError extends Error {
  constructor() {
    super(
      "Idempotency-Key ausente, vazia ou em formato invalido - use de 1 a 255 caracteres " +
        "dentre letras, digitos, '_', '.', ':' ou '-' (recomendado: um UUID por solicitacao logica).",
    );
    this.name = "ChaveIdempotenciaInvalidaError";
  }
}

export class IdempotenciaConteudoDivergenteError extends Error {
  constructor() {
    super(
      "Esta Idempotency-Key ja foi usada para uma solicitacao com conteudo diferente - " +
        "use uma chave nova para uma solicitacao logica diferente.",
    );
    this.name = "IdempotenciaConteudoDivergenteError";
  }
}

export class ConfiguracaoFiscalAusenteError extends Error {
  constructor(estabelecimentoId: string) {
    super(`Estabelecimento ${estabelecimentoId} nao possui configuracao fiscal cadastrada.`);
    this.name = "ConfiguracaoFiscalAusenteError";
  }
}

export class EstabelecimentoSemEmailError extends Error {
  constructor(estabelecimentoId: string) {
    super(
      `Estabelecimento ${estabelecimentoId} nao possui e-mail cadastrado - nao e possivel ` +
        "criar uma sessao de configuracao fiscal.",
    );
    this.name = "EstabelecimentoSemEmailError";
  }
}

export interface SessaoConfiguracaoResumo {
  sessaoId: string;
  estabelecimentoId: string;
  situacao:
    | "pendente"
    | "aguardando_verificacao"
    | "em_andamento"
    | "concluida"
    | "cancelada"
    | "expirada"
    | "revogada";
  criadoEm: string;
  expiraEm: string;
  identidadeVerificadaEm: string | null;
  concluidaEm: string | null;
  canceladaEm: string | null;
  revogadaEm: string | null;
}

export class SessaoConfiguracaoJaExistenteError extends Error {
  constructor(public readonly sessaoExistente: SessaoConfiguracaoResumo) {
    super(
      `Ja existe uma sessao de configuracao fiscal ativa (id: ${sessaoExistente.sessaoId}) para ` +
        "este estabelecimento - consulte-a ou cancele-a antes de solicitar uma nova.",
    );
    this.name = "SessaoConfiguracaoJaExistenteError";
  }
}

export class SessaoConfiguracaoNaoEncontradaError extends Error {
  constructor() {
    super("Sessao de configuracao fiscal nao encontrada.");
    this.name = "SessaoConfiguracaoNaoEncontradaError";
  }
}

export class SessaoConfiguracaoNaoCancelavelError extends Error {
  constructor(public readonly situacaoAtual: SessaoConfiguracaoResumo["situacao"]) {
    super(`Esta sessao ja esta em um estado final (${situacaoAtual}) e nao pode mais ser cancelada.`);
    this.name = "SessaoConfiguracaoNaoCancelavelError";
  }
}

interface LinhaSessao {
  id: string;
  estabelecimento_id: string;
  situacao: SessaoConfiguracaoResumo["situacao"];
  criado_em: string;
  expira_em: string;
  identidade_verificada_em: string | null;
  concluida_em: string | null;
  cancelada_em: string | null;
  revogada_em: string | null;
}

function paraResumoSessao(linha: LinhaSessao): SessaoConfiguracaoResumo {
  return {
    sessaoId: linha.id,
    estabelecimentoId: linha.estabelecimento_id,
    situacao: linha.situacao,
    criadoEm: linha.criado_em,
    expiraEm: linha.expira_em,
    identidadeVerificadaEm: linha.identidade_verificada_em,
    concluidaEm: linha.concluida_em,
    canceladaEm: linha.cancelada_em,
    revogadaEm: linha.revogada_em,
  };
}

const COLUNAS_SESSAO = `id, estabelecimento_id, situacao, criado_em, expira_em,
       identidade_verificada_em, concluida_em, cancelada_em, revogada_em`;

/** Vincula o envelope cifrado a este sistema comercial + chave + sessao - nunca reaproveitavel fora deste registro. */
function contextoAadIdempotencia(
  sistemaComercialId: string,
  chaveIdempotencia: string,
  sessaoId: string,
): Record<string, string> {
  return {
    tipoSegredo: "idempotencia_sessao_configuracao",
    sistemaComercialId,
    chaveIdempotencia,
    sessaoId,
  };
}

function hashConteudoSolicitacao(estabelecimentoId: string, ambiente: Ambiente): string {
  return hashSegredo(JSON.stringify({ estabelecimentoId, ambiente }));
}

function validarChaveIdempotencia(chave: unknown): string {
  if (typeof chave !== "string" || !RE_CHAVE_IDEMPOTENCIA.test(chave)) {
    throw new ChaveIdempotenciaInvalidaError();
  }
  // Comparacao/armazenamento EXATOS - nunca normalizado (sem trim/caixa) alem da validacao
  // de formato acima, para que duas chaves "parecidas mas diferentes" nunca colidam nem
  // sejam tratadas como a mesma solicitacao logica por engano.
  return chave;
}

export interface CriarSessaoConfiguracaoEntrada {
  estabelecimentoId: string;
  sistemaComercialId: string;
  /** Idempotency-Key apresentada pelo sistema comercial - nunca opcional neste endpoint. */
  chaveIdempotencia: unknown;
}

export interface SessaoConfiguracaoCriadaResposta {
  sessaoId: string;
  situacao: "pendente";
  criadoEm: string;
  expiraEm: string;
  /** Devolvido SOMENTE na resposta desta chamada (criacao OU repeticao idempotente legitima). */
  link: string;
  /** true quando esta resposta e a reexibicao de uma solicitacao idempotente anterior, nao uma criacao nova. */
  repeticao: boolean;
}

/**
 * Cria uma sessao de configuracao fiscal, ou reexibe a resposta original se a mesma
 * Idempotency-Key ja tiver sido usada com exatamente o mesmo conteudo. O `ambiente` e
 * SEMPRE resolvido a partir de `configuracoes_fiscais.ambiente_ativo` do proprio
 * estabelecimento - nunca aceito do sistema comercial (nao existe parametro para isso).
 */
export async function criarSessaoConfiguracao(
  db: PgLike,
  provedorKek: ProvedorKek,
  portalBaseUrl: string,
  entrada: CriarSessaoConfiguracaoEntrada,
): Promise<SessaoConfiguracaoCriadaResposta> {
  const chaveIdempotencia = validarChaveIdempotencia(entrada.chaveIdempotencia);
  const { estabelecimentoId, sistemaComercialId } = entrada;

  const client: PgClientLike = await db.connect();
  try {
    await client.query("BEGIN");

    const config = await client.query<{ ambiente_ativo: Ambiente }>(
      `SELECT ambiente_ativo FROM configuracoes_fiscais WHERE estabelecimento_id = $1`,
      [estabelecimentoId],
    );
    if (config.rows.length === 0) {
      throw new ConfiguracaoFiscalAusenteError(estabelecimentoId);
    }
    const ambiente = config.rows[0].ambiente_ativo;
    const hashAtual = hashConteudoSolicitacao(estabelecimentoId, ambiente);

    // Lock 1 de 2 (ordem fixa, nunca invertida): serializa repeticoes desta MESMA chave.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `idem-sessao-config:${sistemaComercialId}:${chaveIdempotencia}`,
    ]);

    // Reuso legitimo apos expirar a janela de retencao - nunca remove um registro ainda
    // dentro da janela (usa o mesmo par sistema_comercial_id+chave_idempotencia do UNIQUE).
    await client.query(
      `DELETE FROM idempotencia_sessoes_configuracao_fiscal
        WHERE sistema_comercial_id = $1 AND chave_idempotencia = $2 AND expira_em <= now()`,
      [sistemaComercialId, chaveIdempotencia],
    );

    const existente = await client.query<{
      hash_conteudo: string;
      sessao_id: string;
      resposta_envelope: EnvelopeCifrado;
    }>(
      `SELECT hash_conteudo, sessao_id, resposta_envelope
         FROM idempotencia_sessoes_configuracao_fiscal
        WHERE sistema_comercial_id = $1 AND chave_idempotencia = $2
        FOR UPDATE`,
      [sistemaComercialId, chaveIdempotencia],
    );

    if (existente.rows.length > 0) {
      const registro = existente.rows[0];
      if (registro.hash_conteudo !== hashAtual) {
        throw new IdempotenciaConteudoDivergenteError();
      }
      const respostaOriginal = JSON.parse(
        decifrarSegredoEnvelope(
          provedorKek,
          contextoAadIdempotencia(sistemaComercialId, chaveIdempotencia, registro.sessao_id),
          registro.resposta_envelope,
        ).toString("utf-8"),
      ) as SessaoConfiguracaoCriadaResposta;
      await client.query("COMMIT");
      return { ...respostaOriginal, repeticao: true };
    }

    // Lock 2 de 2 (mesma ordem em toda chamada - nunca o inverso - para nunca haver deadlock
    // entre duas chamadas concorrentes que adquirem os dois locks em sequencia oposta):
    // serializa solicitacoes DIFERENTES (chaves diferentes) para o mesmo estabelecimento+ambiente.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `sessao-config:${estabelecimentoId}:${ambiente}`,
    ]);

    const sessaoViva = await client.query<LinhaSessao>(
      `SELECT ${COLUNAS_SESSAO} FROM sessoes_configuracao_fiscal
        WHERE estabelecimento_id = $1 AND ambiente = $2
          AND situacao IN ('pendente', 'aguardando_verificacao', 'em_andamento')
          AND expira_em > now()
        FOR UPDATE`,
      [estabelecimentoId, ambiente],
    );
    if (sessaoViva.rows.length > 0) {
      throw new SessaoConfiguracaoJaExistenteError(paraResumoSessao(sessaoViva.rows[0]));
    }

    const sessaoId = randomUUID();
    const tokenBruto = gerarSegredoSeguro(PREFIXO_TOKEN_SESSAO);
    const tokenHash = hashSegredo(tokenBruto);

    let sessaoInserida;
    try {
      sessaoInserida = await client.query<LinhaSessao>(
        `INSERT INTO sessoes_configuracao_fiscal (
           id, estabelecimento_id, ambiente, token_hash, criado_por_tipo,
           criado_por_sistema_comercial_id, expira_em
         ) VALUES ($1, $2, $3, $4, 'sistema_comercial', $5, now() + interval '${VALIDADE_SESSAO_HORAS} hours')
         RETURNING ${COLUNAS_SESSAO}`,
        [sessaoId, estabelecimentoId, ambiente, tokenHash, sistemaComercialId],
      );
    } catch (erroInsercao: unknown) {
      if (erroInsercao && typeof erroInsercao === "object" && (erroInsercao as { code?: string }).code === "MF001") {
        throw new EstabelecimentoSemEmailError(estabelecimentoId);
      }
      throw erroInsercao;
    }

    await client.query(
      `INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento) VALUES ($1, 'criada')`,
      [sessaoId],
    );

    const linha = sessaoInserida.rows[0];
    const respostaOriginal: SessaoConfiguracaoCriadaResposta = {
      sessaoId: linha.id,
      situacao: "pendente",
      criadoEm: linha.criado_em,
      expiraEm: linha.expira_em,
      link: `${portalBaseUrl.replace(/\/+$/, "")}/configuracao-fiscal/${tokenBruto}`,
      repeticao: false,
    };

    const envelope = cifrarSegredoEnvelope(
      provedorKek,
      contextoAadIdempotencia(sistemaComercialId, chaveIdempotencia, sessaoId),
      Buffer.from(JSON.stringify(respostaOriginal), "utf-8"),
    );

    await client.query(
      `INSERT INTO idempotencia_sessoes_configuracao_fiscal (
         sistema_comercial_id, chave_idempotencia, estabelecimento_id, hash_conteudo,
         sessao_id, status_http, resposta_envelope, expira_em
       ) VALUES ($1, $2, $3, $4, $5, 201, $6, now() + interval '${RETENCAO_IDEMPOTENCIA_HORAS} hours')`,
      [sistemaComercialId, chaveIdempotencia, estabelecimentoId, hashAtual, sessaoId, JSON.stringify(envelope)],
    );

    await client.query("COMMIT");
    return respostaOriginal;
  } catch (erro) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

/**
 * Consulta uma sessao - SEMPRE filtrando por `estabelecimentoId` junto do `sessaoId`: uma
 * sessao que existe mas pertence a OUTRO estabelecimento devolve null aqui, exatamente como
 * um id inexistente - a camada HTTP nunca diferencia os dois casos (404 identico, nunca
 * revela a existencia de uma sessao de outro estabelecimento).
 */
export async function consultarSessaoConfiguracao(
  db: PgLike,
  estabelecimentoId: string,
  sessaoId: string,
): Promise<SessaoConfiguracaoResumo | null> {
  const r = await db.query<LinhaSessao>(
    `SELECT ${COLUNAS_SESSAO} FROM sessoes_configuracao_fiscal WHERE id = $1 AND estabelecimento_id = $2`,
    [sessaoId, estabelecimentoId],
  );
  return r.rows[0] ? paraResumoSessao(r.rows[0]) : null;
}

const SITUACOES_CANCELAVEIS = ["pendente", "aguardando_verificacao", "em_andamento"] as const;

/** Cancela uma sessao ainda em estado nao-final. Nunca permite reuso do link apos cancelada. */
export async function cancelarSessaoConfiguracao(
  db: PgLike,
  estabelecimentoId: string,
  sessaoId: string,
): Promise<SessaoConfiguracaoResumo> {
  const r = await db.query<LinhaSessao>(
    `UPDATE sessoes_configuracao_fiscal
        SET situacao = 'cancelada', cancelada_em = now()
      WHERE id = $1 AND estabelecimento_id = $2 AND situacao IN (${SITUACOES_CANCELAVEIS.map((s) => `'${s}'`).join(", ")})
      RETURNING ${COLUNAS_SESSAO}`,
    [sessaoId, estabelecimentoId],
  );
  if (r.rows.length === 0) {
    const existente = await consultarSessaoConfiguracao(db, estabelecimentoId, sessaoId);
    if (!existente) {
      throw new SessaoConfiguracaoNaoEncontradaError();
    }
    throw new SessaoConfiguracaoNaoCancelavelError(existente.situacao);
  }
  await db.query(`INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento) VALUES ($1, 'cancelada')`, [
    sessaoId,
  ]);
  return paraResumoSessao(r.rows[0]);
}
