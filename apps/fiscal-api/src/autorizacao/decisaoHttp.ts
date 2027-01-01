/**
 * Traduz o resultado de avaliarPermissaoOperacionalSistemaComercial em uma
 * decisao HTTP (Etapa 6, secao 8 do pedido): 404 quando o sistema comercial
 * nao tem NENHUM vinculo de autorizacao com o estabelecimento (nunca
 * confirma nem nega a existencia do recurso para quem nao tem relacao
 * alguma com ele - "evitando vazamento de informacoes", secao 8), 403 quando
 * ha vinculo mas a operacao especifica nao e permitida (politica do
 * estabelecimento ou permissao propria do sistema).
 *
 * Um estabelecimento INEXISTENTE cai automaticamente no mesmo caminho de 404:
 * nenhuma linha de autorizacoes_estabelecimento pode referenciar um id que
 * nao existe (FK), entao avaliarAutorizacaoSistemaComercial sempre resolve
 * para "estabelecimento_nao_autorizado" nesse caso - nao e preciso checar a
 * existencia do estabelecimento separadamente.
 */
import type { PgLike } from "@motor-fiscal/database";
import type { OperacaoProtegida } from "@motor-fiscal/shared";
import { avaliarPermissaoOperacionalSistemaComercial } from "./avaliacao.js";

export type DecisaoHttpAutorizacao =
  | { permitido: true }
  | { permitido: false; status: 404; erro: string }
  | { permitido: false; status: 403; erro: string };

export async function autorizarOperacaoHttp(
  db: PgLike,
  sistemaComercialId: string,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): Promise<DecisaoHttpAutorizacao> {
  const resultado = await avaliarPermissaoOperacionalSistemaComercial(
    db,
    sistemaComercialId,
    estabelecimentoId,
    operacao,
  );
  if (resultado.permitido) {
    return { permitido: true };
  }
  if (resultado.autorizacaoSolicitante.origem === "estabelecimento_nao_autorizado") {
    return { permitido: false, status: 404, erro: "Recurso não encontrado ou não acessível." };
  }
  const detalhe = !resultado.autorizacaoSolicitante.permitido
    ? resultado.autorizacaoSolicitante.detalhe
    : resultado.politicaEstabelecimento.detalhe;
  return { permitido: false, status: 403, erro: detalhe };
}
