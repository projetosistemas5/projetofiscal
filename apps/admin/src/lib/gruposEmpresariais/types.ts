/**
 * Grupos empresariais (ajuste de modelagem, pos-Etapa 5 do painel): estrutura
 * OPCIONAL e puramente administrativa/organizacional para agrupar
 * estabelecimentos de um mesmo grupo economico, independente de a que
 * Empresa (titularidade/isolamento de dados - ver src/lib/cadastros/types.ts)
 * cada um pertence.
 *
 * Nunca confundir com Empresa: pertencer ao mesmo grupo NAO concede
 * configuracao fiscal compartilhada, nem autorizacao automatica de sistemas
 * comerciais, nem qualquer efeito de isolamento/seguranca entre
 * estabelecimentos - ver a secao 7 do pedido de ajuste de modelagem.
 *
 * Nao existe ainda no schema real (packages/database/src/simulacao/schema.ts,
 * supabase/migrations) - proposto na migration 0006_grupos_empresariais.sql,
 * nao aplicada. Mesma logica ja seguida para Empresa/Estabelecimento (Etapa 2)
 * e SistemaComercial (Etapa 4): camada administrativa a frente do backend.
 */

export type SituacaoGrupoEmpresarial = "ativo" | "arquivado";

export interface GrupoEmpresarial {
  id: string;
  nome: string;
  descricao?: string;
  /**
   * Estabelecimento controlador - sempre um integrante do proprio grupo
   * (garantido pelos services, nunca por tipo). Null so e valido
   * transitoriamente: grupo recem-criado sem integrantes ainda, ou grupo cuja
   * controladora saiu e uma nova ainda nao foi escolhida (ver
   * gruposEmpresariaisService.removerControladora).
   */
  estabelecimentoControladorId: string | null;
  situacao: SituacaoGrupoEmpresarial;
  criadoEm: string;
  atualizadoEm: string;
}

export type GrupoEmpresarialFormValues = Pick<GrupoEmpresarial, "nome" | "descricao">;

/**
 * Historico de alteracao de controladora (secao 3 do pedido). So registra
 * ALTERACOES EFETIVAS (uma controladora nova sendo definida) - o estado
 * transitorio "sem controladora" (apos removerControladora) nao gera uma
 * linha propria aqui, porque nao ha "nova controladora" nenhuma para
 * registrar; ele fica visivel no proprio GrupoEmpresarial.estabelecimentoControladorId
 * (null) ate a proxima definicao, que ai sim e registrada.
 */
export interface HistoricoControladoraGrupo {
  id: string;
  grupoEmpresarialId: string;
  controladoraAnteriorId: string | null;
  novaControladoraId: string;
  alteradoEm: string;
}

export const LABEL_SITUACAO_GRUPO: Record<SituacaoGrupoEmpresarial, string> = {
  ativo: "Ativo",
  arquivado: "Arquivado",
};
