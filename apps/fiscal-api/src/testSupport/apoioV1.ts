/**
 * Helper de teste da API /v1 (Etapa 6) - monta, sobre o mesmo seed ficticio
 * ja usado pelos testes da Etapa 5.5 (testSupport/apoio.ts), os dados que so
 * a API /v1 precisa: API Key, titularidade do sistema comercial resolvida,
 * permissoes concedidas, autorizacao individual no estabelecimento e
 * configuracao fiscal - alem dos builders de cenarios alternativos (sistema
 * inativo, chave revogada, grupo empresarial ativo/arquivado, excecao
 * individual, segundo estabelecimento nao autorizado) usados pelos testes de
 * autorizacao de v1.test.ts.
 */
import type { AddressInfo } from "node:net";
import { criarBancoSimulado, type PgLike } from "@motor-fiscal/database";
import { MockFiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { OPERACOES_SISTEMA_COMERCIAL, type OperacaoProtegida } from "@motor-fiscal/shared";
import { seedEmissorFicticio, type EmissorFicticioSeed } from "../seedFicticio.js";
import { criarServidor } from "../http/servidor.js";
import { _resetLimitadorParaTestes } from "../http/rotasV1.js";
import { criarApiKey, revogarApiKey } from "../seguranca/apiKeys.js";
import { concederAutorizacao } from "../autorizacao/autorizacoesEstabelecimento.js";
import { definirPermissaoPadraoDoGrupo, definirExcecaoDoEstabelecimento } from "../autorizacao/permissoesGrupo.js";

export interface ContextoTesteV1 {
  db: PgLike;
  provider: MockFiscalAuthorizationProvider;
  seed: EmissorFicticioSeed;
  apiKey: string;
  apiKeyId: string;
}

/**
 * Resolve a titularidade do PROPRIO sistema comercial (campo
 * sistemas_comerciais.titular_id - pre-requisito de concederAutorizacao,
 * ver autorizacao/autorizacoesEstabelecimento.ts). No schema reduzido de
 * simulacao nao ha tabela `titulares` para referenciar (documentado em
 * simulacao/schema.ts) - qualquer uuid nao-nulo satisfaz o pre-requisito.
 */
async function resolverTitularidadeDoSistema(db: PgLike, sistemaComercialId: string): Promise<void> {
  await db.query(`UPDATE sistemas_comerciais SET titular_id = gen_random_uuid() WHERE id = $1`, [
    sistemaComercialId,
  ]);
}

export async function concederTodasAsPermissoes(db: PgLike, sistemaComercialId: string): Promise<void> {
  await db.query(`UPDATE sistemas_comerciais SET permissoes = $1 WHERE id = $2`, [
    OPERACOES_SISTEMA_COMERCIAL,
    sistemaComercialId,
  ]);
}

/**
 * Filtra a operacao em JS (em vez de array_remove) - pg-mem nao implementa
 * array_remove ('function array_remove(text[],text) does not exist'), e esta
 * funcao so existe para apoiar testes, nunca para producao.
 */
export async function removerPermissao(
  db: PgLike,
  sistemaComercialId: string,
  operacao: OperacaoProtegida,
): Promise<void> {
  const r = await db.query<{ permissoes: string[] }>(`SELECT permissoes FROM sistemas_comerciais WHERE id = $1`, [
    sistemaComercialId,
  ]);
  const permissoesRestantes = (r.rows[0]?.permissoes ?? []).filter((op) => op !== operacao);
  await db.query(`UPDATE sistemas_comerciais SET permissoes = $1 WHERE id = $2`, [
    permissoesRestantes,
    sistemaComercialId,
  ]);
}

export async function definirSituacaoSistema(
  db: PgLike,
  sistemaComercialId: string,
  situacao: "ativo" | "inativo",
): Promise<void> {
  await db.query(`UPDATE sistemas_comerciais SET situacao = $1 WHERE id = $2`, [situacao, sistemaComercialId]);
}

export async function criarApiKeyRevogada(db: PgLike, sistemaComercialId: string): Promise<string> {
  const { id, chave } = await criarApiKey(db, sistemaComercialId, "Chave de teste (ja revogada)");
  await revogarApiKey(db, id);
  return chave;
}

/** Cria um grupo empresarial com o estabelecimento do seed como integrante (e controladora). */
export async function colocarEstabelecimentoEmGrupo(
  db: PgLike,
  estabelecimentoId: string,
  situacaoGrupo: "ativo" | "arquivado",
): Promise<string> {
  const grupo = await db.query<{ id: string }>(
    `INSERT INTO grupos_empresariais (nome, situacao, estabelecimento_controlador_id)
     VALUES ('Grupo de Teste (Etapa 6)', $1, $2) RETURNING id`,
    [situacaoGrupo, estabelecimentoId],
  );
  const grupoId = grupo.rows[0].id;
  await db.query(`UPDATE estabelecimentos SET grupo_empresarial_id = $1 WHERE id = $2`, [
    grupoId,
    estabelecimentoId,
  ]);
  return grupoId;
}

export async function definirPadraoGrupo(
  db: PgLike,
  grupoId: string,
  operacao: OperacaoProtegida,
  permitido: boolean,
): Promise<void> {
  await definirPermissaoPadraoDoGrupo(db, grupoId, operacao, permitido);
}

export async function definirExcecaoEstabelecimento(
  db: PgLike,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
  permitido: boolean,
): Promise<void> {
  await definirExcecaoDoEstabelecimento(db, estabelecimentoId, operacao, permitido);
}

/** Segundo estabelecimento da MESMA empresa ficticia, nunca autorizado para o sistema comercial do seed. */
export async function criarEstabelecimentoNaoAutorizado(db: PgLike, empresaId: string): Promise<string> {
  const r = await db.query<{ id: string }>(
    `INSERT INTO estabelecimentos
       (empresa_id, razao_social, cnpj, inscricao_estadual, uf, codigo_ibge_municipio, endereco)
     VALUES ($1, 'OUTRO ESTABELECIMENTO (SIMULACAO)', '22222222000199', '0022222220022', 'MG', '3106200', $2::jsonb)
     RETURNING id`,
    [
      empresaId,
      JSON.stringify({
        xLgr: "RUA NAO AUTORIZADA",
        nro: "200",
        xBairro: "CENTRO",
        cMun: "3106200",
        xMun: "BELO HORIZONTE",
        uf: "MG",
        cep: "30130000",
      }),
    ],
  );
  return r.rows[0].id;
}

/**
 * Monta um contexto de teste de v1 TOTALMENTE autorizado: titularidade do
 * sistema resolvida, todas as 8 operacoes concedidas, autorizacao ativa no
 * estabelecimento do seed, configuracao fiscal cadastrada e uma API Key
 * valida pronta para uso no cabecalho Authorization.
 */
export async function montarContextoV1(): Promise<ContextoTesteV1> {
  const { pool } = criarBancoSimulado();
  const seed = await seedEmissorFicticio(pool);
  const provider = new MockFiscalAuthorizationProvider();

  await resolverTitularidadeDoSistema(pool, seed.sistemaComercialId);
  await concederTodasAsPermissoes(pool, seed.sistemaComercialId);
  await concederAutorizacao(pool, seed.sistemaComercialId, seed.estabelecimentoId);
  await pool.query(`INSERT INTO configuracoes_fiscais (estabelecimento_id) VALUES ($1)`, [
    seed.estabelecimentoId,
  ]);

  const { id: apiKeyId, chave: apiKey } = await criarApiKey(pool, seed.sistemaComercialId, "Chave de teste");

  return { db: pool, provider, seed, apiKey, apiKeyId };
}

export async function subirServidorDeTesteV1() {
  _resetLimitadorParaTestes();
  const ctx = await montarContextoV1();
  const servidor = criarServidor({ db: ctx.db, provider: ctx.provider });
  await new Promise<void>((resolve) => servidor.listen(0, "127.0.0.1", resolve));
  const porta = (servidor.address() as AddressInfo).port;
  return { servidor, baseUrl: `http://127.0.0.1:${porta}`, ctx };
}

export function cabecalhoAuth(apiKey: string): Record<string, string> {
  return { Authorization: `Bearer ${apiKey}` };
}

/** Segundo sistema comercial (mesma empresa ficticia), autenticado, mas SEM nenhuma autorizacao de estabelecimento. */
export async function criarOutroSistemaComercialAutenticado(
  db: PgLike,
  empresaId: string,
): Promise<{ sistemaComercialId: string; apiKey: string }> {
  const r = await db.query<{ id: string }>(
    `INSERT INTO sistemas_comerciais (empresa_id, nome) VALUES ($1, 'Segundo Sistema Comercial de Testes') RETURNING id`,
    [empresaId],
  );
  const sistemaComercialId = r.rows[0].id;
  await resolverTitularidadeDoSistema(db, sistemaComercialId);
  await concederTodasAsPermissoes(db, sistemaComercialId);
  const { chave } = await criarApiKey(db, sistemaComercialId, "Chave do segundo sistema de teste");
  return { sistemaComercialId, apiKey: chave };
}
