/**
 * Auditoria administrativa GERAL do grupo (secao 12 da reestruturacao
 * arquitetural) - criacao, alteracao de dados, inclusao/remocao de
 * integrante, arquivamento/reativacao, concessao/revogacao de permissao
 * padrao e alteracao de excecao individual. Deliberadamente um arquivo (e
 * uma "tabela") SEPARADOS de HistoricoControladoraGrupo (ver types.ts) -
 * aquele already existia, testado e em uso antes desta reestruturacao, e
 * tem semantica propria (so registra TROCAS EFETIVAS de controladora); criar
 * esta trilha mais ampla ao lado dele, em vez de generalizar o existente,
 * evita qualquer risco de regressao no que ja funcionava.
 *
 * Limitacao honesta (ver relatorio final): como este painel NAO tem
 * autenticacao de usuario (sem login, sem sessao), `realizadoPor` nunca pode
 * identificar quem de fato agiu - fica com um valor fixo documentando essa
 * limitacao, pronto para ser preenchido de verdade quando existir um sistema
 * de identidade real.
 */
import { lerLista, salvarLista } from "@/lib/cadastros/storage";

export type TipoEventoAdministrativoGrupo =
  | "criacao_grupo"
  | "alteracao_dados_grupo"
  | "inclusao_integrante"
  | "remocao_integrante"
  | "arquivamento"
  | "reativacao"
  | "permissao_padrao_alterada"
  | "excecao_individual_alterada";

export interface EventoAdministrativoGrupo {
  id: string;
  grupoEmpresarialId: string;
  tipo: TipoEventoAdministrativoGrupo;
  descricao: string;
  valorAnterior: string | null;
  valorNovo: string | null;
  /** Sem autenticacao de usuario neste painel - ver nota no topo do arquivo. */
  realizadoPor: string;
  ocorridoEm: string;
}

const CHAVE = "motor-fiscal:admin:historico-administrativo-grupo:v1";
const REALIZADO_POR_PADRAO = "desconhecido (painel sem autenticação de usuário)";

function carregar(): EventoAdministrativoGrupo[] {
  return lerLista<EventoAdministrativoGrupo>(CHAVE);
}

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `evento-grupo-${Date.now()}`;
}

export function registrarEventoAdministrativoGrupo(
  grupoEmpresarialId: string,
  tipo: TipoEventoAdministrativoGrupo,
  descricao: string,
  valorAnterior: string | null = null,
  valorNovo: string | null = null,
): EventoAdministrativoGrupo {
  const evento: EventoAdministrativoGrupo = {
    id: gerarId(),
    grupoEmpresarialId,
    tipo,
    descricao,
    valorAnterior,
    valorNovo,
    realizadoPor: REALIZADO_POR_PADRAO,
    ocorridoEm: new Date().toISOString(),
  };
  salvarLista(CHAVE, [...carregar(), evento]);
  return evento;
}

export function listarEventosAdministrativosDoGrupo(grupoEmpresarialId: string): EventoAdministrativoGrupo[] {
  return carregar()
    .filter((e) => e.grupoEmpresarialId === grupoEmpresarialId)
    .sort((a, b) => b.ocorridoEm.localeCompare(a.ocorridoEm));
}
