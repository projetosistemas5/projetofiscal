/**
 * Permissoes de grupo empresarial (secoes 5 e 6 da reestruturacao
 * arquitetural): a controladora configura, por OPERACAO do catalogo canonico
 * (src/lib/permissoes/operacoes.ts), um padrao para todos os integrantes do
 * grupo - e cada estabelecimento pode ter uma EXCECAO individual que
 * prevalece sobre esse padrao (nos dois sentidos: permitir onde o grupo
 * bloqueia, ou bloquear onde o grupo permite).
 *
 * So existe esta camada (politica "o que este estabelecimento pode fazer,
 * dentro do seu grupo") - a decisao final de uma operacao concreta sempre
 * combina isto com QUEM esta pedindo (ver src/lib/permissoes/avaliacao.ts,
 * que e quem de fato deve ser chamado antes de executar uma operacao
 * protegida).
 */
import type { OperacaoProtegida } from "@/lib/permissoes/operacoes";
import { DEFINICAO_OPERACOES } from "@/lib/permissoes/operacoes";
import { lerLista, salvarLista } from "@/lib/cadastros/storage";
import { registrarEventoAdministrativoGrupo } from "./historicoAdministrativoGrupo";
import { buscarEstabelecimentoPorId } from "@/lib/cadastros/estabelecimentosService";

export interface PermissaoPadraoGrupo {
  id: string;
  grupoEmpresarialId: string;
  operacao: OperacaoProtegida;
  permitido: boolean;
  atualizadoEm: string;
}

export interface ExcecaoPermissaoEstabelecimento {
  id: string;
  estabelecimentoId: string;
  operacao: OperacaoProtegida;
  permitido: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

const CHAVE_PADRAO = "motor-fiscal:admin:permissoes-padrao-grupo:v1";
const CHAVE_EXCECAO = "motor-fiscal:admin:excecoes-permissao-estabelecimento:v1";

function carregarPadroes(): PermissaoPadraoGrupo[] {
  return lerLista<PermissaoPadraoGrupo>(CHAVE_PADRAO);
}

function carregarExcecoes(): ExcecaoPermissaoEstabelecimento[] {
  return lerLista<ExcecaoPermissaoEstabelecimento>(CHAVE_EXCECAO);
}

function gerarId(prefixo: string): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${prefixo}-${Date.now()}`;
}

/** Permissoes padrao configuradas para um grupo (uma por operacao, no maximo). */
export function listarPermissoesPadraoDoGrupo(grupoEmpresarialId: string): PermissaoPadraoGrupo[] {
  return carregarPadroes().filter((p) => p.grupoEmpresarialId === grupoEmpresarialId);
}

/**
 * null = operacao ainda NAO configurada para este grupo - ver
 * DEFAULT_PERMITIDO_SE_NAO_CONFIGURADO em avaliacao.ts para a politica
 * segura adotada quando isso acontece (nunca confiar em "ausencia de
 * configuracao" como permissao implicita).
 */
export function permissaoPadraoDoGrupo(grupoEmpresarialId: string, operacao: OperacaoProtegida): boolean | null {
  const entrada = carregarPadroes().find((p) => p.grupoEmpresarialId === grupoEmpresarialId && p.operacao === operacao);
  return entrada ? entrada.permitido : null;
}

/** Define (ou atualiza) o padrao do grupo para uma operacao - idempotente por (grupo, operacao). */
export function definirPermissaoPadraoDoGrupo(
  grupoEmpresarialId: string,
  operacao: OperacaoProtegida,
  permitido: boolean,
): PermissaoPadraoGrupo {
  const lista = carregarPadroes();
  const indice = lista.findIndex((p) => p.grupoEmpresarialId === grupoEmpresarialId && p.operacao === operacao);
  const agora = new Date().toISOString();

  if (indice === -1) {
    const nova: PermissaoPadraoGrupo = {
      id: gerarId("perm-padrao"),
      grupoEmpresarialId,
      operacao,
      permitido,
      atualizadoEm: agora,
    };
    salvarLista(CHAVE_PADRAO, [...lista, nova]);
    registrarAlteracaoPermissaoPadrao(grupoEmpresarialId, operacao, permitido);
    return nova;
  }

  const atualizada: PermissaoPadraoGrupo = { ...lista[indice], permitido, atualizadoEm: agora };
  const novaLista = [...lista];
  novaLista[indice] = atualizada;
  salvarLista(CHAVE_PADRAO, novaLista);
  registrarAlteracaoPermissaoPadrao(grupoEmpresarialId, operacao, permitido);
  return atualizada;
}

function registrarAlteracaoPermissaoPadrao(
  grupoEmpresarialId: string,
  operacao: OperacaoProtegida,
  permitido: boolean,
): void {
  registrarEventoAdministrativoGrupo(
    grupoEmpresarialId,
    "permissao_padrao_alterada",
    `Permissão padrão "${DEFINICAO_OPERACOES[operacao].label}" definida como ${permitido ? "permitida" : "bloqueada"}.`,
    null,
    permitido ? "permitido" : "bloqueado",
  );
}

/**
 * Excecoes de UM estabelecimento - nunca listam as de outros integrantes do
 * mesmo grupo (cada estabelecimento mantem a sua propria, mesmo que o padrao
 * do grupo mude - secao 6: "uma excecao individual nunca deve ser apagada
 * silenciosamente quando o padrao do grupo muda").
 */
export function listarExcecoesDoEstabelecimento(estabelecimentoId: string): ExcecaoPermissaoEstabelecimento[] {
  return carregarExcecoes().filter((e) => e.estabelecimentoId === estabelecimentoId);
}

export function excecaoDoEstabelecimento(
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): ExcecaoPermissaoEstabelecimento | null {
  return (
    carregarExcecoes().find((e) => e.estabelecimentoId === estabelecimentoId && e.operacao === operacao) ?? null
  );
}

function registrarAlteracaoExcecao(
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
  descricao: string,
  valorAnterior: string | null,
  valorNovo: string | null,
): void {
  const grupoId = buscarEstabelecimentoPorId(estabelecimentoId)?.grupoEmpresarialId;
  if (!grupoId) return;
  registrarEventoAdministrativoGrupo(
    grupoId,
    "excecao_individual_alterada",
    `${descricao} (${DEFINICAO_OPERACOES[operacao].label}, estabelecimento ${estabelecimentoId}).`,
    valorAnterior,
    valorNovo,
  );
}

export function definirExcecaoDoEstabelecimento(
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
  permitido: boolean,
): ExcecaoPermissaoEstabelecimento {
  const lista = carregarExcecoes();
  const indice = lista.findIndex((e) => e.estabelecimentoId === estabelecimentoId && e.operacao === operacao);
  const agora = new Date().toISOString();

  if (indice === -1) {
    const nova: ExcecaoPermissaoEstabelecimento = {
      id: gerarId("excecao-perm"),
      estabelecimentoId,
      operacao,
      permitido,
      criadoEm: agora,
      atualizadoEm: agora,
    };
    salvarLista(CHAVE_EXCECAO, [...lista, nova]);
    registrarAlteracaoExcecao(estabelecimentoId, operacao, "Exceção individual criada", null, permitido ? "permitido" : "bloqueado");
    return nova;
  }

  const atualizada: ExcecaoPermissaoEstabelecimento = { ...lista[indice], permitido, atualizadoEm: agora };
  const novaLista = [...lista];
  novaLista[indice] = atualizada;
  salvarLista(CHAVE_EXCECAO, novaLista);
  registrarAlteracaoExcecao(
    estabelecimentoId,
    operacao,
    "Exceção individual alterada",
    lista[indice].permitido ? "permitido" : "bloqueado",
    permitido ? "permitido" : "bloqueado",
  );
  return atualizada;
}

/** Remove a excecao (volta a herdar o padrao do grupo) - acao EXPLICITA do usuario, nunca automatica. */
export function removerExcecaoDoEstabelecimento(estabelecimentoId: string, operacao: OperacaoProtegida): void {
  const lista = carregarExcecoes();
  const existente = lista.find((e) => e.estabelecimentoId === estabelecimentoId && e.operacao === operacao);
  const nova = lista.filter((e) => !(e.estabelecimentoId === estabelecimentoId && e.operacao === operacao));
  salvarLista(CHAVE_EXCECAO, nova);
  if (existente) {
    registrarAlteracaoExcecao(
      estabelecimentoId,
      operacao,
      "Exceção individual removida (volta a herdar o padrão do grupo)",
      existente.permitido ? "permitido" : "bloqueado",
      null,
    );
  }
}
