/**
 * Motor de avaliacao de permissoes (secao 7 da reestruturacao arquitetural -
 * marcada pelo pedido como "especialmente importante"). NUNCA e so uma
 * checkbox de UI: toda operacao protegida (ver operacoes.ts) deve passar por
 * `avaliarPermissaoOperacional` antes de ser executada, mesmo nesta camada de
 * painel sem backend real - e a estrutura que uma API real (Etapa 6, ainda
 * nao implementada) devera reusar.
 *
 * A avaliacao tem DUAS perguntas independentes, combinadas por E (AND) nunca
 * por OU:
 *
 * EIXO A - "esta operacao e permitida NESTE estabelecimento, pela politica
 * administrativa dele (grupo ou independente)?" - ver avaliarPoliticaDoEstabelecimento.
 * Nao depende de quem esta pedindo.
 *
 * EIXO B - "o solicitante especifico (hoje, so Sistema Comercial - ver nota
 * abaixo) tem permissao PROPRIA para esta operacao E esta autorizado a operar
 * NESTE estabelecimento especifico?" - ver avaliarAutorizacaoSistemaComercial.
 *
 * Regras de seguranca explicitas do pedido, todas refletidas no codigo
 * abaixo:
 * - uma permissao geral do grupo NUNCA concede acesso sozinha a nenhum
 *   solicitante - precisa do eixo B tambem (ver avaliarPermissaoOperacional).
 * - um bloqueio individual de estabelecimento prevalece sobre uma permissao
 *   geral do grupo (ver avaliarPoliticaDoEstabelecimento: excecao sempre
 *   decide antes do padrao).
 * - uma restricao de seguranca nunca pode ser sobrescrita por uma permissao
 *   de nivel superior (nenhum caminho abaixo concede acesso se qualquer
 *   checagem individual bloquear primeiro).
 * - grupo arquivado NUNCA autoriza nenhuma operacao (ver GRUPO_ARQUIVADO_BLOQUEIA).
 * - esta funcao NUNCA confia em nenhum dado vindo do chamador alem dos ids -
 *   toda checagem busca o estado atual nos services (nunca recebe um objeto
 *   SistemaComercial ou GrupoEmpresarial pronto, que poderia ter sido forjado
 *   por quem chama). Isso e so modelagem/estrutura de dados: a validacao de
 *   IDENTIDADE do solicitante (autenticacao de verdade) continua fora do
 *   escopo desta etapa - ver nota no eixo B.
 */
import type { OperacaoProtegida } from "@/lib/permissoes/operacoes";
import { OPERACOES_SISTEMA_COMERCIAL } from "@/lib/permissoes/operacoes";
import { resolverTitularidade } from "@/lib/gruposEmpresariais/titularidade";
import { excecaoDoEstabelecimento, permissaoPadraoDoGrupo } from "@/lib/gruposEmpresariais/permissoesGrupo";
import { buscarSistemaComercialPorId } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { buscarAutorizacao } from "@/lib/sistemasComerciais/autorizacoesService";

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

/**
 * Operacoes nao configuradas explicitamente no grupo (nem padrao, nem
 * excecao) ficam BLOQUEADAS por padrao - nunca o contrario. "Ausencia de
 * configuracao" nao pode significar "liberado" (requisito implicito de
 * qualquer sistema de permissao serio, e consistente com "uma restricao de
 * seguranca nunca pode ser sobrescrita por uma permissao de nivel superior").
 */
const PERMITIDO_SE_NAO_CONFIGURADO = false;

/** EIXO A - ver cabecalho do arquivo. Nao depende de quem pede, so do proprio estabelecimento. */
export function avaliarPoliticaDoEstabelecimento(
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): ResultadoPoliticaEstabelecimento {
  const titularidade = resolverTitularidade(estabelecimentoId);

  if (!titularidade || titularidade.tipo === "estabelecimento_independente") {
    // Sem grupo = nao existe nenhuma estrutura administrativa superior que
    // possa restringir a operacao - a unica "politica" possivel seria a do
    // proprio dono, que este painel nao modela (nao ha conceito de usuario
    // autenticado - ver nota no eixo B). Tratado como permitido no eixo A;
    // a seguranca real de acesso continua inteiramente no eixo B.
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

  const excecao = excecaoDoEstabelecimento(estabelecimentoId, operacao);
  if (excecao) {
    return {
      permitido: excecao.permitido,
      origem: "excecao_individual",
      detalhe: excecao.permitido
        ? "Permitido por exceção individual deste estabelecimento."
        : "Bloqueado por exceção individual deste estabelecimento (prevalece sobre o padrão do grupo).",
    };
  }

  const padrao = permissaoPadraoDoGrupo(titularidade.grupoEmpresarialId, operacao);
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

/**
 * EIXO B (para integracoes via Sistema Comercial). Busca TUDO pelos ids -
 * nunca recebe de quem chama um objeto SistemaComercial ja pronto, para
 * nunca confiar em dado que possa ter sido montado pelo proprio chamador.
 *
 * NAO modela o outro tipo de solicitante previsto na secao 7 do pedido
 * ("identidade do usuario") porque este painel nao tem autenticacao de
 * usuario alguma (sem login, sem sessao) - ver divergencia documentada no
 * relatorio final. Se/quando existir, deve ganhar uma funcao irma aqui
 * (`avaliarAutorizacaoUsuario`), nunca ser misturada nesta.
 *
 * Ponto de extensao para quando autenticacao de usuario existir (sem
 * reconstruir nada do que ja existe): criar `avaliarAutorizacaoUsuario(usuarioId,
 * estabelecimentoId, operacao)` como irma desta, e um
 * `avaliarPermissaoOperacionalUsuario` irmao de
 * `avaliarPermissaoOperacionalSistemaComercial` abaixo - ambos reaproveitando
 * `avaliarPoliticaDoEstabelecimento` (eixo A) sem nenhuma alteracao, ja que
 * o eixo A e inteiramente agnostico a quem esta pedindo.
 */
export function avaliarAutorizacaoSistemaComercial(
  sistemaComercialId: string,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): ResultadoAutorizacaoSistemaComercial {
  const sistema = buscarSistemaComercialPorId(sistemaComercialId);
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
  const autorizacao = buscarAutorizacao(sistemaComercialId, estabelecimentoId);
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

/**
 * Combinador final PARA SISTEMA COMERCIAL - E (AND) dos dois eixos, nunca OU.
 * Nome explicito (nao so "avaliarPermissaoOperacional") de proposito: deixa
 * claro, ja hoje, que isto cobre um tipo especifico de solicitante - para
 * autenticacao futura de API Key, o resolvedor so precisa traduzir a chave
 * em um `sistemaComercialId` (exatamente como a tabela real `api_keys` ja
 * modela - sistema_comercial_id, chave_hash) e chamar esta MESMA funcao, sem
 * nenhuma alteracao aqui. Para um solicitante tipo "usuario" (quando existir
 * autenticacao de verdade), a funcao irma e aditiva - ver nota no cabecalho
 * do arquivo.
 */
export function avaliarPermissaoOperacionalSistemaComercial(
  sistemaComercialId: string,
  estabelecimentoId: string,
  operacao: OperacaoProtegida,
): ResultadoPermissaoOperacionalSistemaComercial {
  const politicaEstabelecimento = avaliarPoliticaDoEstabelecimento(estabelecimentoId, operacao);
  const autorizacaoSolicitante = avaliarAutorizacaoSistemaComercial(sistemaComercialId, estabelecimentoId, operacao);
  return {
    permitido: politicaEstabelecimento.permitido && autorizacaoSolicitante.permitido,
    politicaEstabelecimento,
    autorizacaoSolicitante,
  };
}
