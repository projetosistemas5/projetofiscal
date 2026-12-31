/**
 * Decide o status FINAL de um documento apos uma falha de comunicacao (Etapa
 * 5.6, achado M2 da auditoria da Etapa 5.5). Usado tanto na primeira
 * tentativa (quando o erro ja nao e temporario) quanto ao esgotar as
 * retentativas da fila (fila.ts) - nunca enquanto a falha ainda for
 * temporaria e houver tentativa restante, que continua como
 * 'erro_comunicacao' (estado interino, aguardando reprocessamento).
 *
 * Regras (fixadas pela autorizacao desta etapa, nao alteraveis sem nova
 * aprovacao):
 * - Uma rejeicao fiscal confirmada (`resultado.tipo === "rejeitado"`) NUNCA
 *   passa por aqui - e tratada a parte, sempre como 'rejeitado'.
 * - Falha comprovadamente anterior a transmissao
 *   (`transmissaoPotencialmenteRealizada === false`) permanece
 *   'erro_comunicacao' - sabemos que nada foi enviado, nao ha ambiguidade a
 *   sinalizar.
 * - Falha apos uma transmissao potencialmente realizada
 *   (`transmissaoPotencialmenteRealizada === true`) vira
 *   'situacao_desconhecida' - o desfecho real (autorizado ou nao pela SEFAZ,
 *   quando houver provider real) e desconhecido; nunca deve ser tratado como
 *   "seguramente nao emitido".
 */
export type StatusFinalErroComunicacao = "erro_comunicacao" | "situacao_desconhecida";

export function statusFinalParaErroComunicacao(
  transmissaoPotencialmenteRealizada: boolean,
): StatusFinalErroComunicacao {
  return transmissaoPotencialmenteRealizada ? "situacao_desconhecida" : "erro_comunicacao";
}
