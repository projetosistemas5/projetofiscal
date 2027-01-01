/**
 * Titularidade tecnica (secao 3 e 9 da reestruturacao arquitetural).
 *
 * Desde que o cadastro de Empresa deixou de ser obrigatorio (ver nota em
 * src/lib/cadastros/types.ts), a titularidade de um estabelecimento - "quem
 * administra os dados e autorizacoes deste estabelecimento" - precisa ser
 * derivada em vez de apontar para uma linha fixa de `empresas`:
 *
 * - Um estabelecimento SEM grupo e sua PROPRIA titular (titularidade
 *   independente) - nada muda para ele se um grupo empresarial qualquer for
 *   criado, editado ou arquivado em outro lugar do sistema.
 * - Um estabelecimento INTEGRANTE de um grupo compartilha a titularidade
 *   ADMINISTRATIVA do grupo, referenciada pela controladora - mas a
 *   controladora e so uma REFERENCIA de quem administra, nunca o "dono" dos
 *   dados: ver a nota de seguranca abaixo.
 *
 * Nota de seguranca (requisito explicito da reestruturacao - "a mudanca da
 * controladora nao pode provocar transferencia acidental, perda ou exposicao
 * de documentos fiscais"): qualquer concessao de acesso (usuario, sistema
 * comercial) deve sempre ser associada ao GRUPO em si (ou ao estabelecimento
 * independente), NUNCA a "quem e a controladora agora". Trocar a controladora
 * muda apenas a referencia administrativa/organizacional - nunca quem tem
 * acesso aos dados. E por isso que `Titularidade` abaixo carrega
 * `estabelecimentoControladorId` só como informação, e os services de
 * permissao (ver permissoesGrupo.ts) chaveiam tudo por `grupoEmpresarialId`,
 * nunca pelo id da controladora.
 */
import { buscarGrupoPorId } from "@/lib/gruposEmpresariais/gruposEmpresariaisService";
import { buscarEstabelecimentoPorId } from "@/lib/cadastros/estabelecimentosService";

export type Titularidade =
  | { tipo: "estabelecimento_independente"; estabelecimentoId: string }
  | {
      tipo: "grupo_empresarial";
      grupoEmpresarialId: string;
      situacaoGrupo: "ativo" | "arquivado";
      estabelecimentoControladorId: string | null;
    };

/** Retorna null apenas se o proprio estabelecimento nao existir. */
export function resolverTitularidade(estabelecimentoId: string): Titularidade | null {
  const estabelecimento = buscarEstabelecimentoPorId(estabelecimentoId);
  if (!estabelecimento) return null;

  if (!estabelecimento.grupoEmpresarialId) {
    return { tipo: "estabelecimento_independente", estabelecimentoId };
  }

  const grupo = buscarGrupoPorId(estabelecimento.grupoEmpresarialId);
  if (!grupo) {
    // Vinculo orfao (grupo apagado por fora do fluxo normal) - nunca deveria
    // acontecer via UI (grupos nunca sao apagados, so arquivados), mas se
    // acontecer o mais seguro e tratar como independente, nunca quebrar.
    return { tipo: "estabelecimento_independente", estabelecimentoId };
  }

  return {
    tipo: "grupo_empresarial",
    grupoEmpresarialId: grupo.id,
    situacaoGrupo: grupo.situacao,
    estabelecimentoControladorId: grupo.estabelecimentoControladorId,
  };
}
