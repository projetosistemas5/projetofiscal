import type { GrupoEmpresarial, GrupoEmpresarialFormValues, HistoricoControladoraGrupo } from "./types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { listarEstabelecimentos } from "@/lib/cadastros/estabelecimentosService";
import type { Estabelecimento } from "@/lib/cadastros/types";
import { GRUPOS_EMPRESARIAIS_SEED, HISTORICO_CONTROLADORA_SEED } from "./seed";
import { registrarEventoAdministrativoGrupo } from "./historicoAdministrativoGrupo";

/**
 * Service do dominio de Grupos Empresariais. So importa estabelecimentosService
 * para LEITURA (listarIntegrantes/contarIntegrantes) - nunca escreve em
 * Estabelecimento. O vinculo propriamente dito (Estabelecimento.grupoEmpresarialId)
 * e sempre escrito pelo proprio EstabelecimentoForm, atraves de
 * estabelecimentosService; a consistencia do lado do grupo (controladora
 * automatica/arquivamento) e orquestrada por vinculoEstabelecimentoGrupo.ts,
 * nunca aqui - mantém os dois dominios sem dependencia circular.
 */

const CHAVE_GRUPOS = "motor-fiscal:admin:grupos-empresariais:v1";
const CHAVE_HISTORICO = "motor-fiscal:admin:historico-controladora-grupo:v1";

function carregarGrupos(): GrupoEmpresarial[] {
  if (chaveNuncaGravada(CHAVE_GRUPOS)) {
    salvarLista(CHAVE_GRUPOS, GRUPOS_EMPRESARIAIS_SEED);
    return GRUPOS_EMPRESARIAIS_SEED;
  }
  return lerLista<GrupoEmpresarial>(CHAVE_GRUPOS);
}

function carregarHistorico(): HistoricoControladoraGrupo[] {
  if (chaveNuncaGravada(CHAVE_HISTORICO)) {
    salvarLista(CHAVE_HISTORICO, HISTORICO_CONTROLADORA_SEED);
    return HISTORICO_CONTROLADORA_SEED;
  }
  return lerLista<HistoricoControladoraGrupo>(CHAVE_HISTORICO);
}

export class GrupoNaoEncontradoError extends Error {
  constructor(id: string) {
    super(`Grupo empresarial ${id} não encontrado.`);
    this.name = "GrupoNaoEncontradoError";
  }
}

export class EstabelecimentoNaoPertenceAoGrupoError extends Error {
  constructor() {
    super("A controladora precisa ser um estabelecimento já vinculado a este grupo.");
    this.name = "EstabelecimentoNaoPertenceAoGrupoError";
  }
}

/**
 * Secao 4 do pedido de reestruturacao: um grupo ARQUIVADO "nao pode ser usado
 * como autorizacao operacional" nem permite "operacoes administrativas
 * comuns" - trocar a controladora e uma delas.
 */
export class GrupoArquivadoError extends Error {
  constructor(acao: string) {
    super(`Não é possível ${acao}: o grupo está arquivado.`);
    this.name = "GrupoArquivadoError";
  }
}

/**
 * Secao 4: reativacao só é permitida "se uma controladora válida puder ser
 * restabelecida" - nunca reabre um grupo sem controladora (deixaria a
 * titularidade tecnica do grupo, ver titularidade.ts, sem referencia valida).
 */
export class ReativacaoSemControladoraValidaError extends Error {
  constructor() {
    super(
      "Não é possível reativar: o grupo não tem integrantes ou não tem uma controladora válida. " +
        "Vincule ao menos um estabelecimento e defina a controladora antes de reativar.",
    );
    this.name = "ReativacaoSemControladoraValidaError";
  }
}

function gerarId(prefixo: string): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${prefixo}-${Date.now()}`;
}

function salvarGrupoParcial(id: string, parcial: Partial<GrupoEmpresarial>): GrupoEmpresarial {
  const lista = carregarGrupos();
  const indice = lista.findIndex((g) => g.id === id);
  if (indice === -1) throw new GrupoNaoEncontradoError(id);

  const atualizado: GrupoEmpresarial = { ...lista[indice], ...parcial, atualizadoEm: new Date().toISOString() };
  const nova = [...lista];
  nova[indice] = atualizado;
  salvarLista(CHAVE_GRUPOS, nova);
  return atualizado;
}

export function listarGrupos(): GrupoEmpresarial[] {
  return carregarGrupos();
}

export function buscarGrupoPorId(id: string): GrupoEmpresarial | null {
  return carregarGrupos().find((g) => g.id === id) ?? null;
}

export function criarGrupo(valores: GrupoEmpresarialFormValues): GrupoEmpresarial {
  const agora = new Date().toISOString();
  const grupo: GrupoEmpresarial = {
    ...valores,
    id: gerarId("grupo"),
    estabelecimentoControladorId: null,
    situacao: "ativo",
    criadoEm: agora,
    atualizadoEm: agora,
  };
  salvarLista(CHAVE_GRUPOS, [...carregarGrupos(), grupo]);
  registrarEventoAdministrativoGrupo(grupo.id, "criacao_grupo", `Grupo "${grupo.nome}" criado.`);
  return grupo;
}

export function atualizarGrupo(id: string, valores: GrupoEmpresarialFormValues): GrupoEmpresarial {
  const grupo = buscarGrupoPorId(id);
  if (!grupo) throw new GrupoNaoEncontradoError(id);
  if (grupo.situacao === "arquivado") throw new GrupoArquivadoError("alterar os dados do grupo");
  const atualizado = salvarGrupoParcial(id, valores);
  registrarEventoAdministrativoGrupo(
    id,
    "alteracao_dados_grupo",
    "Dados administrativos do grupo alterados.",
    JSON.stringify({ nome: grupo.nome, descricao: grupo.descricao ?? null }),
    JSON.stringify({ nome: atualizado.nome, descricao: atualizado.descricao ?? null }),
  );
  return atualizado;
}

/**
 * Arquivar nunca apaga o grupo nem desvincula seus integrantes (secao 4 do
 * pedido: "nao apagar estabelecimentos ou documentos fiscais") - so marca a
 * situacao. A controladora permanece registrada como estava (historico
 * preservado); o painel impede NOVOS vinculos a um grupo arquivado, mas os
 * existentes continuam visiveis.
 */
export function arquivarGrupo(id: string): GrupoEmpresarial {
  const atualizado = salvarGrupoParcial(id, { situacao: "arquivado" });
  registrarEventoAdministrativoGrupo(id, "arquivamento", `Grupo "${atualizado.nome}" arquivado.`);
  return atualizado;
}

export function reativarGrupo(id: string): GrupoEmpresarial {
  const grupo = buscarGrupoPorId(id);
  if (!grupo) throw new GrupoNaoEncontradoError(id);

  const integrantes = listarIntegrantes(id);
  const controladoraValida =
    grupo.estabelecimentoControladorId !== null &&
    integrantes.some((e) => e.id === grupo.estabelecimentoControladorId);
  if (integrantes.length === 0 || !controladoraValida) {
    throw new ReativacaoSemControladoraValidaError();
  }

  const atualizado = salvarGrupoParcial(id, { situacao: "ativo" });
  registrarEventoAdministrativoGrupo(id, "reativacao", `Grupo "${atualizado.nome}" reativado.`);
  return atualizado;
}

export function listarIntegrantes(grupoId: string): Estabelecimento[] {
  return listarEstabelecimentos().filter((e) => e.grupoEmpresarialId === grupoId);
}

export function contarIntegrantes(grupoId: string): number {
  return listarIntegrantes(grupoId).length;
}

function registrarHistorico(grupoId: string, controladoraAnteriorId: string | null, novaControladoraId: string): void {
  const entrada: HistoricoControladoraGrupo = {
    id: gerarId("historico-controladora"),
    grupoEmpresarialId: grupoId,
    controladoraAnteriorId,
    novaControladoraId,
    alteradoEm: new Date().toISOString(),
  };
  salvarLista(CHAVE_HISTORICO, [...carregarHistorico(), entrada]);
}

/**
 * Define/troca a controladora (secao 3 do pedido) - sempre valida que o novo
 * estabelecimento ja e integrante do grupo (nunca confia so no tipo). Sempre
 * registra historico, mesmo na primeira definicao (controladoraAnteriorId
 * null e um valor legitimo de historico: "nao tinha controladora antes").
 */
export function definirControladora(grupoId: string, novoEstabelecimentoId: string): GrupoEmpresarial {
  const grupo = buscarGrupoPorId(grupoId);
  if (!grupo) throw new GrupoNaoEncontradoError(grupoId);
  if (grupo.situacao === "arquivado") throw new GrupoArquivadoError("alterar a controladora");

  const pertenceAoGrupo = listarIntegrantes(grupoId).some((e) => e.id === novoEstabelecimentoId);
  if (!pertenceAoGrupo) throw new EstabelecimentoNaoPertenceAoGrupoError();

  if (grupo.estabelecimentoControladorId === novoEstabelecimentoId) return grupo;

  registrarHistorico(grupoId, grupo.estabelecimentoControladorId, novoEstabelecimentoId);
  return salvarGrupoParcial(grupoId, { estabelecimentoControladorId: novoEstabelecimentoId });
}

/**
 * So define a controladora quando o grupo AINDA NAO tem uma (secao 3: "ao
 * vincular o primeiro estabelecimento, ele vira controladora inicial" / "novos
 * integrantes nao substituem a controladora existente"). Usada pela
 * orquestracao em vinculoEstabelecimentoGrupo.ts logo apos salvar um
 * estabelecimento vinculado a um grupo.
 */
export function definirControladoraSeAusente(grupoId: string, estabelecimentoId: string): void {
  const grupo = buscarGrupoPorId(grupoId);
  if (!grupo || grupo.estabelecimentoControladorId !== null) return;
  definirControladora(grupoId, estabelecimentoId);
}

/**
 * Deixa o grupo temporariamente sem controladora (nunca gera linha de
 * historico - ver nota em HistoricoControladoraGrupo). So deve ser chamada
 * quando a propria controladora saiu do grupo e ainda restam outros
 * integrantes (ver vinculoEstabelecimentoGrupo.ts - o caminho normal do
 * formulario bloqueia essa situacao antes de chegar aqui; existe so como
 * salvaguarda para nunca deixar estabelecimentoControladorId apontando para
 * um estabelecimento que nao pertence mais ao grupo).
 */
export function removerControladora(grupoId: string): GrupoEmpresarial {
  return salvarGrupoParcial(grupoId, { estabelecimentoControladorId: null });
}

export function listarHistoricoControladora(grupoId: string): HistoricoControladoraGrupo[] {
  return carregarHistorico()
    .filter((h) => h.grupoEmpresarialId === grupoId)
    .sort((a, b) => b.alteradoEm.localeCompare(a.alteradoEm));
}

export function restaurarGruposDemonstracao(): GrupoEmpresarial[] {
  salvarLista(CHAVE_GRUPOS, GRUPOS_EMPRESARIAIS_SEED);
  salvarLista(CHAVE_HISTORICO, HISTORICO_CONTROLADORA_SEED);
  return GRUPOS_EMPRESARIAIS_SEED;
}
