/**
 * Autenticacao do portal de configuracao fiscal por link seguro (Etapa 4.3.1) - dois segredos
 * independentes, nunca um substituindo o outro:
 *
 * 1) Token do link (ja existente desde a Etapa 4.2, `sessoes_configuracao_fiscal.token_hash`):
 *    identifica a sessao de configuracao. So e usado para solicitar/confirmar o OTP - nunca
 *    novamente depois disso.
 * 2) Token de trabalho (`token_trabalho_hash`, migration 0011): gerado com CSPRNG somente
 *    depois da confirmacao correta do OTP, independente do token do link, usado para
 *    autenticar as chamadas seguintes via cookie HttpOnly. Nunca e o token do link reaproveitado.
 *
 * Ambos seguem o mesmo padrao hash-only ja usado por token_hash/api_keys.chave_hash
 * (segredosSeguros.ts - CSPRNG + SHA-256) - nenhuma tecnica nova. O codigo OTP em si usa um
 * segredo ADICIONAL (otpHmac.ts, HMAC-SHA-256 com pepper) por ter baixa entropia propria (6
 * digitos) - ver otpHmac.ts para o raciocinio completo.
 *
 * Toda consulta autenticada revalida a `situacao` e a `expira_em` da sessao NO BANCO a cada
 * chamada (nunca confia em um cookie "valido na emissao") - uma sessao cancelada, revogada ou
 * expirada depois da emissao do cookie deixa de autenticar imediatamente.
 *
 * Nenhuma funcao deste arquivo retorna dado cadastral/fiscal do estabelecimento - isso e
 * escopo da Etapa 4.3.2 (ainda nao implementada). As respostas aqui se limitam ao estritamente
 * necessario para o fluxo de autenticacao (id da sessao, estabelecimento, ambiente, situacao,
 * expiracao, e-mail mascarado).
 */
import type { PgLike, PgClientLike } from "@motor-fiscal/database";
import { gerarSegredoSeguro, hashSegredo } from "../seguranca/segredosSeguros.js";
import {
  gerarCodigoOtp,
  hashCodigoOtp,
  compararHashCodigoOtp,
  type ProvedorOtpHmac,
} from "../seguranca/otpHmac.js";
import type { EnviadorDeEmail } from "./emailPortal.js";

export type Ambiente = "homologacao" | "producao";

export type SituacaoSessao =
  | "pendente"
  | "aguardando_verificacao"
  | "em_andamento"
  | "concluida"
  | "cancelada"
  | "expirada"
  | "revogada";

/** Situacoes em que o fluxo de autenticacao (solicitar/confirmar OTP) ainda pode prosseguir. */
const SITUACOES_AUTENTICAVEIS: readonly SituacaoSessao[] = ["pendente", "aguardando_verificacao", "em_andamento"];

const LIMITE_TENTATIVAS_OTP = 5;
const LIMITE_REENVIOS_OTP = 5;
const VALIDADE_OTP_MINUTOS = 10;
/** Intervalo minimo entre duas solicitacoes de codigo para a mesma sessao - protecao contra abuso de reenvio. */
const INTERVALO_MINIMO_REENVIO_MS = 60_000;
const PREFIXO_TOKEN_TRABALHO = "mf_wrk_";

export class TokenSessaoInvalidoError extends Error {
  constructor() {
    super("Link de configuracao invalido, expirado ou ja encerrado.");
    this.name = "TokenSessaoInvalidoError";
  }
}

export class OtpNaoSolicitadoError extends Error {
  constructor() {
    super("Nenhum codigo de verificacao foi solicitado para esta sessao - solicite um antes de confirmar.");
    this.name = "OtpNaoSolicitadoError";
  }
}

export class OtpExpiradoError extends Error {
  constructor() {
    super("O codigo de verificacao expirou - solicite um novo.");
    this.name = "OtpExpiradoError";
  }
}

export class OtpIncorretoError extends Error {
  constructor() {
    super("Codigo de verificacao incorreto.");
    this.name = "OtpIncorretoError";
  }
}

export class OtpTentativasEsgotadasError extends Error {
  constructor() {
    super("Numero maximo de tentativas deste codigo foi atingido - solicite um novo codigo.");
    this.name = "OtpTentativasEsgotadasError";
  }
}

export class OtpReenvioLimiteError extends Error {
  constructor() {
    super("Numero maximo de reenvios de codigo foi atingido para esta sessao.");
    this.name = "OtpReenvioLimiteError";
  }
}

export class OtpReenvioMuitoRapidoError extends Error {
  constructor(public readonly aguardarMs: number) {
    super("Aguarde antes de solicitar um novo codigo.");
    this.name = "OtpReenvioMuitoRapidoError";
  }
}

export class TokenTrabalhoInvalidoError extends Error {
  constructor() {
    super("Sessao de trabalho invalida, expirada ou encerrada.");
    this.name = "TokenTrabalhoInvalidoError";
  }
}

interface LinhaSessaoAuth {
  id: string;
  estabelecimento_id: string;
  ambiente: Ambiente;
  situacao: SituacaoSessao;
  criado_em: string;
  expira_em: string;
  email_destino: string;
  consumido_em: string | null;
}

const COLUNAS_SESSAO_AUTH = `id, estabelecimento_id, ambiente, situacao, criado_em, expira_em, email_destino, consumido_em`;

function sessaoAutenticavel(sessao: LinhaSessaoAuth): boolean {
  return SITUACOES_AUTENTICAVEIS.includes(sessao.situacao) && new Date(sessao.expira_em) > new Date();
}

/**
 * Usado exclusivamente para decidir se o TOKEN DO LINK ainda pode solicitar/confirmar OTP -
 * nunca usado por autenticarSessaoTrabalho (o consumo do link nao afeta o token de trabalho ja
 * emitido). `consumido_em` e preenchido uma unica vez, na mesma operacao atomica que confirma
 * o OTP pela primeira vez (ver confirmarOtp) - a partir dai o link deixa de ser um canal de
 * autenticacao, mesmo que a sessao em si continue valida (em_andamento, nao expirada).
 */
function sessaoAceitaAutenticacaoPorLink(sessao: LinhaSessaoAuth): boolean {
  return sessaoAutenticavel(sessao) && sessao.consumido_em === null;
}

function mascararEmail(email: string): string {
  const [usuario, dominio] = email.split("@");
  if (!dominio || usuario.length === 0) return "***";
  const visivel = usuario.slice(0, 1);
  return `${visivel}${"*".repeat(Math.max(usuario.length - 1, 1))}@${dominio}`;
}

/** Registra 'tentativa_reuso_token' FORA da transacao principal (que sera revertida) - auditoria sempre durável. */
async function registrarTentativaReusoToken(db: PgLike, sessaoId: string, sessao: LinhaSessaoAuth): Promise<void> {
  await db.query(
    `INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento, detalhe) VALUES ($1, 'tentativa_reuso_token', $2)`,
    [sessaoId, JSON.stringify({ situacao: sessao.situacao, consumido: sessao.consumido_em !== null })],
  );
}

export interface SolicitarOtpResposta {
  sessaoId: string;
  emailMascarado: string;
  expiraEm: string;
}

/**
 * Resolve a sessao pelo token do link e solicita (ou reenvia) um codigo OTP para o e-mail ja
 * cadastrado do estabelecimento. Pode ser chamada mais de uma vez ENQUANTO o link ainda nao
 * tiver sido consumido (reenvio legitimo antes da primeira confirmacao correta). Depois que
 * `confirmarOtp` consome o link com sucesso (`consumido_em` preenchido), nenhuma chamada
 * seguinte a esta funcao com o MESMO token do link e aceita - a autenticacao passa a depender
 * exclusivamente do token de trabalho (ver autenticarSessaoTrabalho). Isto e deliberado: um
 * cookie perdido depois da confirmacao nunca e recuperado reabrindo o mesmo link.
 */
export async function solicitarOtp(
  db: PgLike,
  provedorOtpHmac: ProvedorOtpHmac,
  enviadorEmail: EnviadorDeEmail,
  tokenBruto: unknown,
): Promise<SolicitarOtpResposta> {
  if (typeof tokenBruto !== "string" || tokenBruto.length === 0) {
    throw new TokenSessaoInvalidoError();
  }
  const tokenHash = hashSegredo(tokenBruto);

  const client: PgClientLike = await db.connect();
  try {
    await client.query("BEGIN");

    const r = await client.query<LinhaSessaoAuth>(
      `SELECT ${COLUNAS_SESSAO_AUTH} FROM sessoes_configuracao_fiscal WHERE token_hash = $1 FOR UPDATE`,
      [tokenHash],
    );
    const sessao = r.rows[0];
    if (!sessao) {
      await client.query("ROLLBACK");
      throw new TokenSessaoInvalidoError();
    }
    if (!sessaoAceitaAutenticacaoPorLink(sessao)) {
      await client.query("ROLLBACK");
      await registrarTentativaReusoToken(db, sessao.id, sessao);
      throw new TokenSessaoInvalidoError();
    }

    // Limite de reenvios: conta TODOS os codigos ja gerados para esta sessao (vivos ou nao) -
    // nunca decresce, entao nunca pode ser burlado invalidando/expirando codigos antigos.
    const contagem = await client.query<{ total: string }>(
      `SELECT count(*)::int AS total FROM codigos_verificacao_identidade WHERE sessao_id = $1`,
      [sessao.id],
    );
    if (Number(contagem.rows[0].total) >= LIMITE_REENVIOS_OTP) {
      await client.query("ROLLBACK");
      throw new OtpReenvioLimiteError();
    }

    // Intervalo minimo entre reenvios - olha o codigo mais recente (vivo ou nao).
    const ultimo = await client.query<{ criado_em: string }>(
      `SELECT criado_em FROM codigos_verificacao_identidade WHERE sessao_id = $1 ORDER BY criado_em DESC LIMIT 1`,
      [sessao.id],
    );
    if (ultimo.rows[0]) {
      const decorridoMs = Date.now() - new Date(ultimo.rows[0].criado_em).getTime();
      if (decorridoMs < INTERVALO_MINIMO_REENVIO_MS) {
        await client.query("ROLLBACK");
        throw new OtpReenvioMuitoRapidoError(INTERVALO_MINIMO_REENVIO_MS - decorridoMs);
      }
    }

    // Invalida o codigo vivo anterior (se existir) NA MESMA transacao do INSERT do novo -
    // atomico com o indice unico parcial da migration 0009 (nunca dois codigos vivos ao mesmo tempo).
    await client.query(
      `UPDATE codigos_verificacao_identidade SET invalidado_em = now()
        WHERE sessao_id = $1 AND invalidado_em IS NULL AND verificado_em IS NULL`,
      [sessao.id],
    );

    const codigo = gerarCodigoOtp();
    const { versao } = provedorOtpHmac.obterAtivo();
    const codigoHash = hashCodigoOtp(provedorOtpHmac, versao, codigo);

    const novoCodigo = await client.query<{ expira_em: string }>(
      `INSERT INTO codigos_verificacao_identidade (sessao_id, codigo_hash, versao_segredo_hmac, expira_em)
       VALUES ($1, $2, $3, now() + interval '${VALIDADE_OTP_MINUTOS} minutes')
       RETURNING expira_em`,
      [sessao.id, codigoHash, versao],
    );

    if (sessao.situacao === "pendente") {
      await client.query(`UPDATE sessoes_configuracao_fiscal SET situacao = 'aguardando_verificacao' WHERE id = $1`, [
        sessao.id,
      ]);
    }

    await client.query(
      `INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento) VALUES ($1, 'verificacao_solicitada')`,
      [sessao.id],
    );

    await client.query("COMMIT");

    // Envio FORA da transacao - nunca reverte a gravacao do codigo por falha de rede do envio;
    // o codigo ja esta gravado e valido, e o cliente pode pedir reenvio se o e-mail nao chegar.
    await enviadorEmail.enviar(
      sessao.email_destino,
      "Codigo de verificacao - Motor Fiscal",
      `Seu codigo de verificacao e: ${codigo}\nValido por ${VALIDADE_OTP_MINUTOS} minutos. ` +
        "Nao compartilhe este codigo com ninguem.",
    );

    return {
      sessaoId: sessao.id,
      emailMascarado: mascararEmail(sessao.email_destino),
      expiraEm: novoCodigo.rows[0].expira_em,
    };
  } catch (erro) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

export interface ConfirmarOtpResposta {
  sessaoId: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
  /** Token de trabalho EM TEXTO PURO - devolvido somente aqui; a camada HTTP o coloca no cookie e descarta. */
  tokenTrabalho: string;
  expiraEm: string;
}

/**
 * Valida o codigo informado. Em caso de erro (codigo incorreto), o incremento de `tentativas`
 * e o evento de auditoria sao PERSISTIDOS mesmo assim (commit antes de lancar o erro) - e
 * exatamente esse registro que impede reenvio "resetar" o orcamento de tentativas de um
 * atacante: o numero de tentativas e por codigo, nunca apagado.
 */
export async function confirmarOtp(
  db: PgLike,
  provedorOtpHmac: ProvedorOtpHmac,
  tokenBruto: unknown,
  codigoDigitado: unknown,
): Promise<ConfirmarOtpResposta> {
  if (typeof tokenBruto !== "string" || tokenBruto.length === 0) {
    throw new TokenSessaoInvalidoError();
  }
  if (typeof codigoDigitado !== "string" || !/^\d{6}$/.test(codigoDigitado)) {
    throw new OtpIncorretoError();
  }
  const tokenHash = hashSegredo(tokenBruto);

  const client: PgClientLike = await db.connect();
  try {
    await client.query("BEGIN");

    const r = await client.query<LinhaSessaoAuth>(
      `SELECT ${COLUNAS_SESSAO_AUTH} FROM sessoes_configuracao_fiscal WHERE token_hash = $1 FOR UPDATE`,
      [tokenHash],
    );
    const sessao = r.rows[0];
    if (!sessao) {
      await client.query("ROLLBACK");
      throw new TokenSessaoInvalidoError();
    }
    if (!sessaoAceitaAutenticacaoPorLink(sessao)) {
      await client.query("ROLLBACK");
      await registrarTentativaReusoToken(db, sessao.id, sessao);
      throw new TokenSessaoInvalidoError();
    }

    const codigoLinha = await client.query<{
      id: string;
      codigo_hash: string;
      versao_segredo_hmac: number;
      expira_em: string;
      tentativas: number;
    }>(
      `SELECT id, codigo_hash, versao_segredo_hmac, expira_em, tentativas
         FROM codigos_verificacao_identidade
        WHERE sessao_id = $1 AND invalidado_em IS NULL AND verificado_em IS NULL
        FOR UPDATE`,
      [sessao.id],
    );
    const codigo = codigoLinha.rows[0];
    if (!codigo) {
      await client.query("ROLLBACK");
      throw new OtpNaoSolicitadoError();
    }
    if (new Date(codigo.expira_em) <= new Date()) {
      await client.query("ROLLBACK");
      throw new OtpExpiradoError();
    }
    if (codigo.tentativas >= LIMITE_TENTATIVAS_OTP) {
      await client.query("ROLLBACK");
      throw new OtpTentativasEsgotadasError();
    }

    const hashDigitado = hashCodigoOtp(provedorOtpHmac, codigo.versao_segredo_hmac, codigoDigitado);
    const correto = compararHashCodigoOtp(hashDigitado, codigo.codigo_hash);

    if (!correto) {
      await client.query(`UPDATE codigos_verificacao_identidade SET tentativas = tentativas + 1 WHERE id = $1`, [
        codigo.id,
      ]);
      await client.query(
        `INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento) VALUES ($1, 'tentativa_verificacao_invalida')`,
        [sessao.id],
      );
      // Commit deliberado ANTES de lancar: o incremento de tentativas e o evento precisam
      // persistir mesmo quando a chamada termina em erro (ver docstring da funcao).
      await client.query("COMMIT");
      throw new OtpIncorretoError();
    }

    const tokenTrabalho = gerarSegredoSeguro(PREFIXO_TOKEN_TRABALHO);
    const tokenTrabalhoHash = hashSegredo(tokenTrabalho);

    await client.query(`UPDATE codigos_verificacao_identidade SET verificado_em = now() WHERE id = $1`, [codigo.id]);
    // `consumido_em` e gravado AQUI, na MESMA operacao atomica (mesma transacao, mesma
    // instrucao) que confirma a identidade e emite o token de trabalho - o `WHERE ... AND
    // consumido_em IS NULL` e um cinto-e-suspensorio: o SELECT ... FOR UPDATE feito no inicio
    // da funcao ja serializa duas confirmacoes concorrentes da mesma sessao (a segunda so
    // prossegue depois que a primeira commitou, e nesse ponto sessaoAceitaAutenticacaoPorLink
    // ja teria rejeitado), mas este WHERE garante que, mesmo numa mudanca futura de codigo, o
    // token de trabalho de uma sessao ja consumida NUNCA seja sobrescrito silenciosamente.
    const atualizacaoSessao = await client.query<{ id: string }>(
      `UPDATE sessoes_configuracao_fiscal
          SET identidade_verificada_em = now(), situacao = 'em_andamento', token_trabalho_hash = $2, consumido_em = now()
        WHERE id = $1 AND consumido_em IS NULL
        RETURNING id`,
      [sessao.id, tokenTrabalhoHash],
    );
    if (atualizacaoSessao.rows.length === 0) {
      // Nunca deveria acontecer dado o lock adquirido no inicio da funcao - tratado, ainda
      // assim, como reuso de token (nunca gera/sobrescreve um token de trabalho as cegas).
      await client.query("ROLLBACK");
      await registrarTentativaReusoToken(db, sessao.id, sessao);
      throw new TokenSessaoInvalidoError();
    }
    await client.query(
      `INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento) VALUES ($1, 'identidade_verificada')`,
      [sessao.id],
    );

    await client.query("COMMIT");

    return {
      sessaoId: sessao.id,
      estabelecimentoId: sessao.estabelecimento_id,
      ambiente: sessao.ambiente,
      tokenTrabalho,
      expiraEm: sessao.expira_em,
    };
  } catch (erro) {
    // ROLLBACK apos um COMMIT ja efetivado (caso do codigo incorreto acima) e um no-op seguro
    // no Postgres (so emite um aviso "no transaction in progress") - nunca desfaz o que ja
    // foi confirmado.
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

export interface SessaoTrabalhoAutenticada {
  sessaoId: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
  situacao: SituacaoSessao;
  expiraEm: string;
}

/**
 * Autentica uma chamada pelo token de trabalho (valor bruto, lido do cookie pela camada HTTP)
 * - revalida `situacao`/`expira_em` NO BANCO a cada chamada, nunca confiando em um cookie
 * "valido na emissao". Reutilizavel por qualquer endpoint protegido futuro (Etapa 4.3.2).
 */
export async function autenticarSessaoTrabalho(
  db: PgLike,
  tokenTrabalhoBruto: unknown,
): Promise<SessaoTrabalhoAutenticada> {
  if (typeof tokenTrabalhoBruto !== "string" || tokenTrabalhoBruto.length === 0) {
    throw new TokenTrabalhoInvalidoError();
  }
  const hash = hashSegredo(tokenTrabalhoBruto);
  const r = await db.query<LinhaSessaoAuth>(
    `SELECT ${COLUNAS_SESSAO_AUTH} FROM sessoes_configuracao_fiscal WHERE token_trabalho_hash = $1`,
    [hash],
  );
  const sessao = r.rows[0];
  if (!sessao || !sessaoAutenticavel(sessao)) {
    throw new TokenTrabalhoInvalidoError();
  }
  return {
    sessaoId: sessao.id,
    estabelecimentoId: sessao.estabelecimento_id,
    ambiente: sessao.ambiente,
    situacao: sessao.situacao,
    expiraEm: sessao.expira_em,
  };
}
