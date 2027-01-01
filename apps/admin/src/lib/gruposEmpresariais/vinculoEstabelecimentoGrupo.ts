/**
 * Orquestracao do vinculo Estabelecimento <-> Grupo Empresarial (secao 3 do
 * pedido de ajuste de modelagem). Fica em arquivo proprio, nunca dentro de
 * gruposEmpresariaisService.ts ou estabelecimentosService.ts, porque precisa
 * ler E escrever nos dois dominios - colocar isso em qualquer um dos dois
 * services criaria uma dependencia circular entre eles (cadastros <-> grupos).
 *
 * Usado exclusivamente pelo EstabelecimentoForm, em volta do salvamento que
 * ele ja faz hoje (criarEstabelecimento/atualizarEstabelecimento):
 *
 * 1) ANTES de salvar: verificarTrocaDeGrupo - bloqueia (a) a troca/remocao de
 *    grupo se este estabelecimento e a controladora atual e ainda restam
 *    outros integrantes (teria que deixar o grupo sem controladora "por
 *    acidente", o que a secao 3 proibe: "exigir a escolha de outra
 *    controladora"), e (b) vincular-se a um grupo ARQUIVADO (secao 4: "nao
 *    permite novos integrantes").
 * 2) DEPOIS de salvar com sucesso: sincronizarAposSalvar - define a
 *    controladora automaticamente se o grupo novo ainda nao tiver uma, e
 *    arquiva o grupo anterior se este era seu ultimo integrante.
 */
import { listarIntegrantes, buscarGrupoPorId, definirControladoraSeAusente, removerControladora, arquivarGrupo } from "./gruposEmpresariaisService";
import { registrarEventoAdministrativoGrupo } from "./historicoAdministrativoGrupo";

export class ControladoraVinculoObrigatorioError extends Error {
  constructor(nomeGrupo: string) {
    super(
      `Este estabelecimento é a controladora do grupo "${nomeGrupo}" e ainda há outros integrantes nele. ` +
        "Defina outra controladora em Grupos empresariais antes de remover ou trocar o vínculo.",
    );
    this.name = "ControladoraVinculoObrigatorioError";
  }
}

/**
 * Retorna uma mensagem de bloqueio (para exibir no formulario) ou null se a
 * troca pode prosseguir. Deve ser chamada ANTES de persistir o estabelecimento.
 */
export function verificarTrocaDeGrupo(
  estabelecimentoId: string,
  grupoAnteriorId: string | null,
  grupoNovoId: string | null,
): string | null {
  if (grupoNovoId && grupoNovoId !== grupoAnteriorId) {
    const grupoNovo = buscarGrupoPorId(grupoNovoId);
    if (grupoNovo?.situacao === "arquivado") {
      return `O grupo "${grupoNovo.nome}" está arquivado e não aceita novos integrantes.`;
    }
  }

  if (!grupoAnteriorId || grupoAnteriorId === grupoNovoId) return null;

  const grupoAnterior = buscarGrupoPorId(grupoAnteriorId);
  if (grupoAnterior?.estabelecimentoControladorId !== estabelecimentoId) return null;

  const outrosIntegrantes = listarIntegrantes(grupoAnteriorId).filter((e) => e.id !== estabelecimentoId);
  if (outrosIntegrantes.length === 0) return null;

  return new ControladoraVinculoObrigatorioError(grupoAnterior.nome).message;
}

/**
 * Deve ser chamada DEPOIS de o estabelecimento ja estar salvo com o novo
 * grupoEmpresarialId (listarIntegrantes(grupoAnteriorId) ja nao inclui mais
 * este estabelecimento neste ponto).
 */
export function sincronizarAposSalvar(
  estabelecimentoId: string,
  grupoAnteriorId: string | null,
  grupoNovoId: string | null,
): void {
  if (grupoAnteriorId && grupoAnteriorId !== grupoNovoId) {
    const grupoAnterior = buscarGrupoPorId(grupoAnteriorId);
    if (grupoAnterior) {
      registrarEventoAdministrativoGrupo(
        grupoAnteriorId,
        "remocao_integrante",
        `Estabelecimento ${estabelecimentoId} removido do grupo "${grupoAnterior.nome}".`,
      );
    }
    if (grupoAnterior?.estabelecimentoControladorId === estabelecimentoId) {
      const restantes = listarIntegrantes(grupoAnteriorId);
      if (restantes.length === 0) {
        arquivarGrupo(grupoAnteriorId);
      } else {
        // Defensivo: verificarTrocaDeGrupo ja deveria ter bloqueado este
        // caminho antes do salvamento - nunca deixa estabelecimentoControladorId
        // apontando para quem saiu do grupo, mesmo que essa guarda falhe.
        removerControladora(grupoAnteriorId);
      }
    }
  }

  if (grupoNovoId && grupoNovoId !== grupoAnteriorId) {
    const grupoNovo = buscarGrupoPorId(grupoNovoId);
    if (grupoNovo) {
      registrarEventoAdministrativoGrupo(
        grupoNovoId,
        "inclusao_integrante",
        `Estabelecimento ${estabelecimentoId} incluído no grupo "${grupoNovo.nome}".`,
      );
    }
    definirControladoraSeAusente(grupoNovoId, estabelecimentoId);
  }
}
