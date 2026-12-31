/**
 * Tipos do contrato de autorizacao fiscal (Etapa 5.5). Estes tipos sao os
 * mesmos que a futura integracao oficial com a SEFAZ devera implementar -
 * nenhum deles e exclusivo do simulador.
 */

export interface SolicitacaoAutorizacao {
  chaveAcesso: string;
  xmlAssinado: string;
  /** so 'simulacao' e valido enquanto nao existir provider oficial (Etapa 6+). */
  ambiente: "simulacao";
  /** usado SOMENTE pelo MockFiscalAuthorizationProvider - um provider oficial real
   * nunca tera esse campo, porque a resposta vem de verdade da SEFAZ. */
  cenarioSimulado?: CenarioSimulado;
}

/**
 * Fonte unica de verdade dos valores validos de cenario simulado (Etapa 5.8,
 * achado M6 - RELATORIO_AUDITORIA_ETAPA_5_5.md): o tipo CenarioSimulado e
 * DERIVADO deste array, nunca o contrario - evita a lista existir duas vezes
 * (uma no tipo, outra em algum schema Zod/SQL) e divergir com o tempo.
 * Consumido por: MockFiscalAuthorizationProvider.ts (switch), tiposApi.ts
 * (enum Zod do corpo HTTP) e packages/database/src/simulacao/schema.ts
 * (CHECK da coluna documentos_fiscais.cenario_simulado).
 */
export const CENARIOS_SIMULADOS = [
  "autorizacao",
  "rejeicao_781",
  "rejeicao_ficticia_9999",
  "timeout",
  "indisponivel",
  "resposta_invalida",
] as const;

export type CenarioSimulado = (typeof CENARIOS_SIMULADOS)[number];

export type ResultadoAutorizacao =
  | { tipo: "autorizado"; protocolo: string; dhRecbto: string }
  | { tipo: "rejeitado"; codigo: string; motivo: string }
  | {
      tipo: "erro_comunicacao";
      motivo: string;
      temporario: boolean;
      /**
       * true: a falha ocorreu depois de uma transmissao potencialmente
       * realizada (ex.: timeout aguardando resposta, ou uma resposta foi
       * recebida mas nao pode ser interpretada com seguranca) - o desfecho
       * real e desconhecido, pode ou nao ter sido autorizado.
       * false: a falha e comprovadamente anterior a qualquer transmissao
       * (ex.: o autorizador nunca foi alcancado) - seguro assumir que nada
       * foi enviado.
       * Usado para decidir entre manter 'erro_comunicacao' ou avancar para
       * 'situacao_desconhecida' ao esgotar tentativas (Etapa 5.6, achado M2).
       */
      transmissaoPotencialmenteRealizada: boolean;
    };

export interface ConsultaSituacaoInput {
  chaveAcesso: string;
}

export type ResultadoConsultaSituacao =
  | { tipo: "nao_encontrado" }
  | { tipo: "autorizado"; protocolo: string }
  | { tipo: "rejeitado"; codigo: string; motivo: string }
  | { tipo: "cancelado"; protocoloCancelamento: string }
  | { tipo: "erro_comunicacao"; motivo: string };

export interface CancelamentoInput {
  chaveAcesso: string;
  protocoloAutorizacao: string;
  justificativa: string;
  /** usado SOMENTE pelo MockFiscalAuthorizationProvider, para o cenario C
   * (erro de comunicacao) - nao existe em um provider oficial real. */
  cenarioSimulado?: Extract<CenarioSimulado, "timeout" | "indisponivel">;
}

export type ResultadoCancelamento =
  | { tipo: "cancelado"; protocolo: string }
  | { tipo: "rejeitado"; codigo: string; motivo: string }
  | { tipo: "erro_comunicacao"; motivo: string };
