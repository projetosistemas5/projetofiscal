/**
 * Envelope RESTRITO de configuracao fiscal para o Portal (Etapa 4.3.2). Nunca reaproveita
 * `atualizarConfiguracaoFiscal` (configuracaoFiscal.ts) diretamente: aquele servico aceita
 * `ambienteAtivo`/`seriePadrao`/`versaoQrcode`, decisoes exclusivas do Motor Fiscal (admin) -
 * o Portal so tem legitimidade para cadastrar/substituir certificado e CSC. Toda operacao fixa
 * `estabelecimentoId`/`ambiente` a partir da SESSAO DE TRABALHO ja autenticada
 * (`SessaoTrabalhoAutenticada`, ver autenticacaoPortal.ts) - nunca de um campo do corpo da
 * requisicao, query string ou cabecalho controlado pelo navegador.
 *
 * Limites de tamanho do certificado (PFX em base64 dentro de JSON, decisao aprovada da Etapa
 * 4.3.2) - coerentes entre todas as camadas:
 *   - PFX real (e-CNPJ A1) tipicamente tem poucos KB (raramente passa de dezenas de KB mesmo
 *     com cadeia completa). LIMITE_PFX_BRUTO_BYTES (256 KB decodificado) fica uma ordem de
 *     grandeza acima de qualquer caso real conhecido - nao e uma regra da SEFAZ, e uma margem
 *     de engenharia deliberadamente generosa, documentada para revisao se algum certificado
 *     legitimo algum dia for rejeitado por isto.
 *   - LIMITE_CORPO_CERTIFICADO_BYTES (corpo JSON inteiro, Content-Length) cobre o inchaco do
 *     base64 (~4/3 do valor bruto) mais uma margem para os demais campos do corpo (senha,
 *     cnpj) - calculado a partir de LIMITE_PFX_BRUTO_BYTES, nunca um numero solto.
 *   - O proxy (Vercel Rewrite) e o navegador nunca sao o gargalo real: ambos toleram payloads
 *     ordens de grandeza maiores que os definidos aqui - o teto mais apertado e sempre o desta
 *     camada, de proposito.
 *   - A validacao de tamanho/formato acontece SEMPRE antes de qualquer chamada a
 *     `validarCertificadoA1`/upload de Storage - um certificado invalido ou grande demais nunca
 *     chega a gerar um arquivo orfao (ver `substituirCertificado`, que so faz upload DEPOIS da
 *     validacao pura).
 */
import type { PgLike, PgClientLike } from "@motor-fiscal/database";
import type { ProvedorKek } from "@motor-fiscal/fiscal-core";
import type { ArmazenamentoCertificados } from "./armazenamentoCertificados.js";
import { substituirCertificado, type CertificadoResumo } from "./certificados.js";
import { cadastrarCsc, listarCsc, CscNaoEncontradoError, type CscResumo } from "./csc.js";
import { consultarSituacaoFiscal, type SituacaoFiscalResumo } from "./situacaoFiscal.js";
import type { SessaoTrabalhoAutenticada } from "./autenticacaoPortal.js";

/** PFX decodificado (bytes reais do certificado) - ver docstring do modulo. */
export const LIMITE_PFX_BRUTO_BYTES = 256 * 1024;
/**
 * Corpo JSON inteiro de POST /portal/certificado: base64 de `LIMITE_PFX_BRUTO_BYTES` infla em
 * ~4/3 (Math.ceil para nunca subestimar), mais 8 KB de folga para `senha`/envelope JSON - nunca
 * um numero redondo escolhido sem relacao com o limite real.
 */
export const LIMITE_CORPO_CERTIFICADO_BYTES = Math.ceil((LIMITE_PFX_BRUTO_BYTES * 4) / 3) + 8 * 1024;

const RE_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const LIMITE_SENHA_CARACTERES = 256;
const LIMITE_IDENTIFICADOR_CSC_CARACTERES = 20;
const LIMITE_CSC_CARACTERES = 256;

export class SessaoNaoEmAndamentoError extends Error {
  constructor() {
    super("Esta sessão de configuração não está mais em andamento - solicite um novo link.");
    this.name = "SessaoNaoEmAndamentoError";
  }
}

export class CertificadoEntradaInvalidaError extends Error {
  constructor(motivo: string) {
    super(`Certificado inválido: ${motivo}`);
    this.name = "CertificadoEntradaInvalidaError";
  }
}

export class CscEntradaInvalidaError extends Error {
  constructor(motivo: string) {
    super(`CSC inválido: ${motivo}`);
    this.name = "CscEntradaInvalidaError";
  }
}

export class PendenciasNaoResolvidasError extends Error {
  constructor(public readonly pendencias: SituacaoFiscalResumo["pendencias"]) {
    super("Ainda há pendências de configuração fiscal - esta sessão não pode ser concluída.");
    this.name = "PendenciasNaoResolvidasError";
  }
}

function exigirSessaoEmAndamento(sessao: SessaoTrabalhoAutenticada): void {
  // Defesa em profundidade: na pratica o cookie so existe apos confirmarOtp, que ja deixa a
  // sessao 'em_andamento' - situacoes anteriores (pendente/aguardando_verificacao) nunca tem um
  // token de trabalho emitido. Mantido explicito para nunca depender so dessa premissa.
  if (sessao.situacao !== "em_andamento") {
    throw new SessaoNaoEmAndamentoError();
  }
}

/**
 * Recorte PUBLICO de um CSC ativo, para a lista exibida na Tela 5 do Portal (permitir
 * revogacao) - so os 4 campos que a interface precisa. Nunca o valor do CSC, nunca
 * estabelecimentoId/ambiente (ja redundantes com o nivel superior da resposta) nem
 * dataRevogacao (lista so traz ativos).
 */
export interface CscAtivoPortal {
  id: string;
  identificadorCsc: string;
  status: CscResumo["status"];
  dataAtivacao: string;
}

export interface ConfiguracaoPortalResumo extends SituacaoFiscalResumo {
  cscAtivos: CscAtivoPortal[];
}

/**
 * GET /portal/configuracao - pendencias + metadados + lista de CSC ativos (para a Tela 5
 * revogar), nunca nenhum segredo (PFX/senha/valor do CSC em claro). `cscAtivos` e aditivo sobre
 * `SituacaoFiscalResumo` (usado tambem por /v1) - nunca altera o tipo/contrato compartilhado,
 * so este envelope proprio do Portal.
 */
export async function consultarConfiguracaoPortal(
  db: PgLike,
  sessao: SessaoTrabalhoAutenticada,
): Promise<ConfiguracaoPortalResumo> {
  const situacao = await consultarSituacaoFiscal(db, sessao.estabelecimentoId, sessao.ambiente);
  if (!situacao) {
    // Nao deveria acontecer: a sessao so existe porque o estabelecimento ja tinha configuracao
    // fiscal no momento da criacao (criarSessaoConfiguracao exige isso). Erro de dominio, nunca
    // uma excecao crua vazando para o chamador HTTP.
    throw new SessaoNaoEmAndamentoError();
  }

  // `sessao.estabelecimentoId`/`sessao.ambiente` (nunca da query/corpo) - mesmo isolamento ja
  // usado por `enviarCertificadoPortal`/`cadastrarCscPortal`/`revogarCscPortal`.
  const cscs = await listarCsc(db, sessao.estabelecimentoId, sessao.ambiente);
  const cscAtivos: CscAtivoPortal[] = cscs
    .filter((c) => c.status === "ativo")
    .map((c) => ({ id: c.id, identificadorCsc: c.identificadorCsc, status: c.status, dataAtivacao: c.dataAtivacao }));

  return { ...situacao, cscAtivos };
}

export interface EnviarCertificadoPortalEntrada {
  pfxBase64: unknown;
  senha: unknown;
}

function decodificarPfxOuFalhar(pfxBase64: unknown): Buffer {
  if (typeof pfxBase64 !== "string" || pfxBase64.length === 0) {
    throw new CertificadoEntradaInvalidaError("campo 'pfxBase64' ausente ou vazio.");
  }
  if (!RE_BASE64.test(pfxBase64)) {
    throw new CertificadoEntradaInvalidaError("campo 'pfxBase64' não é base64 válido.");
  }
  const bytes = Buffer.from(pfxBase64, "base64");
  if (bytes.length === 0) {
    throw new CertificadoEntradaInvalidaError("campo 'pfxBase64' não é base64 válido.");
  }
  if (bytes.length > LIMITE_PFX_BRUTO_BYTES) {
    throw new CertificadoEntradaInvalidaError(
      `arquivo decodificado excede o limite de ${LIMITE_PFX_BRUTO_BYTES} bytes.`,
    );
  }
  return bytes;
}

function validarSenhaOuFalhar(senha: unknown): string {
  if (typeof senha !== "string" || senha.length === 0) {
    throw new CertificadoEntradaInvalidaError("campo 'senha' ausente ou vazio.");
  }
  if (senha.length > LIMITE_SENHA_CARACTERES) {
    throw new CertificadoEntradaInvalidaError(`campo 'senha' excede ${LIMITE_SENHA_CARACTERES} caracteres.`);
  }
  return senha;
}

interface LinhaCnpjEstabelecimento {
  cnpj: string;
}

/**
 * Cadastra/substitui o certificado A1 do estabelecimento+ambiente DA SESSAO. O CNPJ esperado
 * (usado por `validarCertificadoA1` para conferir o certificado enviado contra o estabelecimento
 * real) vem sempre do banco, nunca do corpo da requisicao - o cliente nao pode alegar ser outro
 * CNPJ so preenchendo um campo.
 */
export async function enviarCertificadoPortal(
  db: PgLike,
  armazenamento: ArmazenamentoCertificados,
  provedorKek: ProvedorKek,
  sessao: SessaoTrabalhoAutenticada,
  entrada: EnviarCertificadoPortalEntrada,
): Promise<CertificadoResumo> {
  exigirSessaoEmAndamento(sessao);
  const pfx = decodificarPfxOuFalhar(entrada.pfxBase64);
  const senha = validarSenhaOuFalhar(entrada.senha);

  const estab = await db.query<LinhaCnpjEstabelecimento>(`SELECT cnpj FROM estabelecimentos WHERE id = $1`, [
    sessao.estabelecimentoId,
  ]);
  const cnpjEstabelecimento = estab.rows[0]?.cnpj;
  if (!cnpjEstabelecimento) {
    throw new SessaoNaoEmAndamentoError();
  }

  const resumo = await substituirCertificado(db, armazenamento, provedorKek, {
    estabelecimentoId: sessao.estabelecimentoId,
    ambiente: sessao.ambiente,
    cnpjEstabelecimento,
    pfx,
    senha,
  });

  await db.query(
    `INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento, detalhe)
     VALUES ($1, 'etapa_concluida', $2)`,
    [sessao.sessaoId, JSON.stringify({ etapa: "certificado" })],
  );

  return resumo;
}

export interface CadastrarCscPortalEntrada {
  identificadorCsc: unknown;
  csc: unknown;
}

function validarIdentificadorCscOuFalhar(identificadorCsc: unknown): string {
  if (typeof identificadorCsc !== "string" || identificadorCsc.trim().length === 0) {
    throw new CscEntradaInvalidaError("campo 'identificadorCsc' ausente ou vazio.");
  }
  if (identificadorCsc.length > LIMITE_IDENTIFICADOR_CSC_CARACTERES) {
    throw new CscEntradaInvalidaError(`campo 'identificadorCsc' excede ${LIMITE_IDENTIFICADOR_CSC_CARACTERES} caracteres.`);
  }
  return identificadorCsc;
}

function validarCscOuFalhar(csc: unknown): string {
  if (typeof csc !== "string" || csc.length === 0) {
    throw new CscEntradaInvalidaError("campo 'csc' ausente ou vazio.");
  }
  if (csc.length > LIMITE_CSC_CARACTERES) {
    throw new CscEntradaInvalidaError(`campo 'csc' excede ${LIMITE_CSC_CARACTERES} caracteres.`);
  }
  return csc;
}

export async function cadastrarCscPortal(
  db: PgLike,
  provedorKek: ProvedorKek,
  sessao: SessaoTrabalhoAutenticada,
  entrada: CadastrarCscPortalEntrada,
): Promise<CscResumo> {
  exigirSessaoEmAndamento(sessao);
  const identificadorCsc = validarIdentificadorCscOuFalhar(entrada.identificadorCsc);
  const csc = validarCscOuFalhar(entrada.csc);

  const resumo = await cadastrarCsc(db, provedorKek, {
    estabelecimentoId: sessao.estabelecimentoId,
    ambiente: sessao.ambiente,
    identificadorCsc,
    csc,
  });

  await db.query(
    `INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento, detalhe)
     VALUES ($1, 'etapa_concluida', $2)`,
    [sessao.sessaoId, JSON.stringify({ etapa: "csc", cscId: resumo.id })],
  );

  return resumo;
}

interface LinhaCscRevogacao {
  id: string;
  estabelecimento_id: string;
  ambiente: string;
  identificador_csc: string;
  status: "ativo" | "revogado";
  data_ativacao: string;
  data_revogacao: string | null;
}

function paraResumoCscRevogado(linha: LinhaCscRevogacao): CscResumo {
  return {
    id: linha.id,
    estabelecimentoId: linha.estabelecimento_id,
    ambiente: linha.ambiente as CscResumo["ambiente"],
    identificadorCsc: linha.identificador_csc,
    status: linha.status,
    dataAtivacao: linha.data_ativacao,
    dataRevogacao: linha.data_revogacao,
  };
}

/**
 * Revoga um CSC do estabelecimento+ambiente DA SESSAO - nunca reaproveita `revogarCsc` puro
 * (csc.ts), que so recebe o id e confiaria cegamente nele: aqui o `WHERE` inclui
 * estabelecimento_id+ambiente da sessao, entao um id de OUTRO estabelecimento simplesmente nao
 * casa nenhuma linha (404 identico a um id inexistente - nunca revela a existencia do CSC de
 * outro estabelecimento).
 */
export async function revogarCscPortal(
  db: PgLike,
  sessao: SessaoTrabalhoAutenticada,
  cscId: string,
): Promise<CscResumo> {
  exigirSessaoEmAndamento(sessao);
  const r = await db.query<LinhaCscRevogacao>(
    `UPDATE csc_historico
        SET status = 'revogado', data_revogacao = now()
      WHERE id = $1 AND estabelecimento_id = $2 AND ambiente = $3 AND status = 'ativo'
      RETURNING id, estabelecimento_id, ambiente, identificador_csc, status, data_ativacao, data_revogacao`,
    [cscId, sessao.estabelecimentoId, sessao.ambiente],
  );
  if (r.rows.length === 0) {
    throw new CscNaoEncontradoError(cscId);
  }

  await db.query(
    `INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento, detalhe)
     VALUES ($1, 'etapa_concluida', $2)`,
    [sessao.sessaoId, JSON.stringify({ etapa: "csc_revogado", cscId })],
  );

  return paraResumoCscRevogado(r.rows[0]);
}

/**
 * Conclui a sessao de configuracao - EXCLUSIVAMENTE apos o proprio backend reconfirmar, via
 * `consultarSituacaoFiscal`, que nao ha pendencias (nunca aceita a afirmacao do cliente). Nunca
 * altera `ambiente_ativo`/autoriza producao - "concluida" aqui significa so "o cliente terminou
 * de preencher o que cabia a ele", nunca uma decisao de negocio do Motor Fiscal. Serializado
 * pelo SELECT...FOR UPDATE da propria sessao: duas chamadas concorrentes nunca concluem a mesma
 * sessao duas vezes (a segunda encontra `situacao` ja diferente de 'em_andamento' e falha).
 */
export async function concluirConfiguracaoPortal(
  db: PgLike,
  sessao: SessaoTrabalhoAutenticada,
): Promise<SituacaoFiscalResumo> {
  const client: PgClientLike = await db.connect();
  try {
    await client.query("BEGIN");

    const linhaSessao = await client.query<{ situacao: string }>(
      `SELECT situacao FROM sessoes_configuracao_fiscal WHERE id = $1 FOR UPDATE`,
      [sessao.sessaoId],
    );
    if (linhaSessao.rows[0]?.situacao !== "em_andamento") {
      throw new SessaoNaoEmAndamentoError();
    }

    // Le via `db` (o pool), nao `client`: consultarSituacaoFiscal espera PgLike (query+connect+
    // end), que PgClientLike nao satisfaz. Sem perda de consistencia - READ COMMITTED ja faz
    // cada statement enxergar o ultimo dado confirmado, com ou sem a mesma transacao, e as
    // tabelas lidas aqui (certificados/csc_historico/configuracoes_fiscais) nao sao escritas por
    // esta funcao - so o lock da propria sessao (acima) precisa estar na mesma transacao.
    const situacaoFiscal = await consultarSituacaoFiscal(db, sessao.estabelecimentoId, sessao.ambiente);
    if (!situacaoFiscal || !situacaoFiscal.prontoParaEmissao) {
      throw new PendenciasNaoResolvidasError(situacaoFiscal?.pendencias ?? []);
    }

    await client.query(
      `UPDATE sessoes_configuracao_fiscal SET situacao = 'concluida', concluida_em = now() WHERE id = $1`,
      [sessao.sessaoId],
    );
    await client.query(`INSERT INTO eventos_sessao_configuracao_fiscal (sessao_id, tipo_evento) VALUES ($1, 'concluida')`, [
      sessao.sessaoId,
    ]);

    await client.query("COMMIT");
    return situacaoFiscal;
  } catch (erro) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}
