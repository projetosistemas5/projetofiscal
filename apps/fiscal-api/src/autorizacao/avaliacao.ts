/**
 * Motor de avaliacao de permissoes (Etapa 6) - porta para o backend (SQL,
 * async) do motor ja aprovado em apps/admin/src/lib/permissoes/avaliacao.ts.
 * MESMAS DUAS PERGUNTAS, combinadas por E (AND), nunca por OU:
 *
 * EIXO A - "esta operacao e permitida NESTE estabelecimento, pela politica
 * administrativa dele (grupo ou independente)?" - nao depende de quem pede.
 * EIXO B - "o sistema comercial solicitante tem a permissao PROPRIA para esta
 * operacao E esta autorizado a operar NESTE estabelecimento especifico?"
 *
 * Regras de seguranca (identicas ao arquivo original):
 * - permissao geral do grupo NUNCA concede acesso sozinha - precisa do eixo B.
 * - bloqueio individual de estabelecimento prevalece sobre o padrao do grupo.
 * - grupo arquivado NUNCA autoriza nenhuma operacao.
 * - ausencia de configuracao de padrao do grupo bloqueia por padrao (nunca libera).
 * - NUNCA confia em nenhum dado vindo do chamador alem dos ids - toda
 *   checagem busca o estado atual no banco (nunca recebe um objeto pronto).
 */
import type { PgLike } from "@motor-fiscal/database";
import type { OperacaoProtegida } from "@motor-fiscal/shared";
import { OPERACOES_SISTEMA_COMERCIAL } from "@motor-fiscal/shared";
import { resolverTitularidade } from "./titularidade.js";
import { permissaoPadraoDoGrupo, excecaoDoEstabelecimento } from "./permissoesGrupo.js";
import { buscarAutorizacao } from "./autorizacoesEstabelecimento.js";

export type OrigemPoliticaEstabelecimento =
  | "estabelecimento_independente"
  | "excecao_individual"
  | "padrao_grupo"
  | "grupo_arquivado"
  | "padrao_nao_configurado";

export interface ResultadoPoliticaEstabelecimento {
  permitido: boolean;
  origem: OrigemPoliticaEstabelecimento;
  detalhe: string;
}

/** Ausencia de configuracao nunca significa "liberado" - bloqueado por padrao. */
const PERMITIDO_SE_NAO_CONFIGURADO = false;

/** EIXO A. */
export async function avaliarPoliticaDoEstabelecimento(
  db: PgLike,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): Promise<ResultadoPoliticaEstabelecimento> {
  const titularidade = await resolverTitularidade(db, estabelecimentoId);

  if (!titularidade || titularidade.tipo === "estabelecimento_independente") {
    return {
      permitido: true,
      origem: "estabelecimento_independente",
      detalhe: "Estabelecimento sem grupo - não há política de grupo que restrinja esta operação.",
    };
  }

  if (titularidade.situacaoGrupo === "arquivado") {
    return {
      permitido: false,
      origem: "grupo_arquivado",
      detalhe: "O grupo deste estabelecimento está arquivado e não pode autorizar nenhuma operação.",
    };
  }

  const excecao = await excecaoDoEstabelecimento(db, estabelecimentoId, operacao);
  if (excecao) {
    return {
      permitido: excecao.permitido,
      origem: "excecao_individual",
      detalhe: excecao.permitido
        ? "Permitido por exceção individual deste estabelecimento."
        : "Bloqueado por exceção individual deste estabelecimento (prevalece sobre o padrão do grupo).",
    };
  }

  const padrao = await permissaoPadraoDoGrupo(db, titularidade.grupoEmpresarialId, operacao);
  if (padrao === null) {
    return {
      permitido: PERMITIDO_SE_NAO_CONFIGURADO,
      origem: "padrao_nao_configurado",
      detalhe: "O grupo ainda não configurou um padrão para esta operação - bloqueado por segurança.",
    };
  }

  return {
    permitido: padrao,
    origem: "padrao_grupo",
    detalhe: padrao ? "Permitido pelo padrão do grupo." : "Bloqueado pelo padrão do grupo.",
  };
}

export type OrigemAutorizacaoSistemaComercial =
  | "sistema_nao_encontrado"
  | "sistema_inativo"
  | "operacao_nao_concedida_ao_sistema"
  | "estabelecimento_nao_autorizado"
  | "autorizado";

export interface ResultadoAutorizacaoSistemaComercial {
  permitido: boolean;
  origem: OrigemAutorizacaoSistemaComercial;
  detalhe: string;
}

/** EIXO B. Busca tudo pelos ids - nunca recebe um objeto pronto de quem chama. */
export async function avaliarAutorizacaoSistemaComercial(
  db: PgLike,
  sistemaComercialId: string,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): Promise<ResultadoAutorizacaoSistemaComercial> {
  const r = await db.query<{ situacao: "ativo" | "inativo"; permissoes: OperacaoProtegida[] }>(
    `SELECT situacao, permissoes FROM sistemas_comerciais WHERE id = $1`,
    [sistemaComercialId],
  );
  const sistema = r.rows[0];
  if (!sistema) {
    return { permitido: false, origem: "sistema_nao_encontrado", detalhe: "Sistema comercial não encontrado." };
  }
  if (sistema.situacao !== "ativo") {
    return { permitido: false, origem: "sistema_inativo", detalhe: "O sistema comercial está inativo." };
  }
  if (!OPERACOES_SISTEMA_COMERCIAL.includes(operacao) || !sistema.permissoes.includes(operacao)) {
    return {
      permitido: false,
      origem: "operacao_nao_concedida_ao_sistema",
      detalhe: "Este sistema comercial não tem esta operação concedida em suas permissões.",
    };
  }
  const autorizacao = await buscarAutorizacao(db, sistemaComercialId, estabelecimentoId);
  if (!autorizacao || autorizacao.situacao !== "autorizado") {
    return {
      permitido: false,
      origem: "estabelecimento_nao_autorizado",
      detalhe: "Este sistema comercial não está autorizado a operar neste estabelecimento.",
    };
  }
  return { permitido: true, origem: "autorizado", detalhe: "Sistema comercial autorizado nos dois níveis." };
}

export interface ResultadoPermissaoOperacionalSistemaComercial {
  permitido: boolean;
  politicaEstabelecimento: ResultadoPoliticaEstabelecimento;
  autorizacaoSolicitante: ResultadoAutorizacaoSistemaComercial;
}

/** Combinador final - E (AND) dos dois eixos, nunca OU. */
export async function avaliarPermissaoOperacionalSistemaComercial(
  db: PgLike,
  sistemaComercialId: string,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): Promise<ResultadoPermissaoOperacionalSistemaComercial> {
  const politicaEstabelecimento = await avaliarPoliticaDoEstabelecimento(db, estabelecimentoId, operacao);
  const autorizacaoSolicitante = await avaliarAutorizacaoSistemaComercial(
    db,
    sistemaComercialId,
    estabelecimentoId,
    operacao,
  );
  return {
    permitido: politicaEstabelecimento.permitido && autorizacaoSolicitante.permitido,
    politicaEstabelecimento,
    autorizacaoSolicitante,
  };
}
