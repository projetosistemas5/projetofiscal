import type { StatusDocumentoFiscal } from "@/lib/types";
import type { CenarioSimulado, DocumentoFiscal, OrigemRejeicao } from "./types";

export const LABEL_CENARIO_SIMULADO: Record<CenarioSimulado, string> = {
  autorizacao: "Autorização (fluxo normal)",
  rejeicao_781: "Rejeição fiscal — código 781",
  rejeicao_ficticia_9999: "Rejeição fictícia de demonstração — código 9999",
  timeout: "Tempo limite excedido (timeout)",
  indisponivel: "Ambiente simulado indisponível",
  resposta_invalida: "Resposta inválida do ambiente simulado",
};

export const LABEL_ORIGEM_REJEICAO: Record<OrigemRejeicao, string> = {
  validacao_xsd: "Validação de schema (XSD), antes do envio",
  provedor_autorizacao: "Retorno do ambiente simulado de autorização",
};

/**
 * Descrição legível por humanos da situação atual do documento (pedida na
 * seção 6 do Etapa 5). Reflete exatamente a semântica documentada no motor
 * fiscal (apps/fiscal-api/src/servicos/{emissao,fila,statusErroComunicacao}.ts)
 * - em especial, o cuidado de NUNCA apresentar `situacao_desconhecida` como
 * sinônimo de "falhou" ou "pode reemitir com segurança".
 */
export function descreverSituacao(documento: DocumentoFiscal): string {
  switch (documento.status) {
    case "autorizado":
      return "Documento autorizado pelo ambiente simulado. Situação final.";
    case "rejeitado":
      return documento.origemRejeicao === "validacao_xsd"
        ? "Rejeitado antes do envio, por falha de validação de schema (XSD). Situação final."
        : "Rejeitado pelo ambiente simulado após o envio. Situação final.";
    case "cancelado":
      return "Documento autorizado anteriormente e cancelado em seguida. Situação final.";
    case "pendente_retorno":
      return "Em processamento — aguardando retorno do ambiente simulado. É a única situação considerada transitória pelo motor fiscal.";
    case "erro_comunicacao":
      return documento.transmissaoPotencialmenteRealizada
        ? "Falha de comunicação após um envio que pode ter sido processado. Elegível para nova tentativa automática, mas o resultado da tentativa anterior ainda não é certo."
        : "Falha de comunicação antes da transmissão ser concluída. Elegível para nova tentativa automática.";
    case "situacao_desconhecida":
      return "Resultado real desconhecido após falha de comunicação possivelmente ocorrida já depois do envio (ex.: timeout). NÃO deve ser tratado como falha confirmada nem como seguro para reemitir sem antes consultar a situação real junto ao ambiente.";
  }
}

/**
 * "Ocorrência" (seção 7 — Falhas e Ocorrências) é, deliberadamente, um
 * conjunto MENOR que "todo status diferente de autorizado": uma rejeição
 * fiscal (rejeitado) é um desfecho normal e esperado do fluxo, não uma
 * falha operacional. Só entram aqui as duas situações que de fato pedem
 * atenção operacional.
 */
export function ehOcorrencia(documento: DocumentoFiscal): boolean {
  return documento.status === "erro_comunicacao" || documento.status === "situacao_desconhecida";
}

export const LABEL_TIPO_OCORRENCIA: Record<"erro_comunicacao" | "situacao_desconhecida", string> = {
  erro_comunicacao: "Falha de comunicação",
  situacao_desconhecida: "Situação desconhecida",
};

export function tomOcorrencia(status: StatusDocumentoFiscal): "amber" | "purple" | "neutro" {
  if (status === "situacao_desconhecida") return "purple";
  if (status === "erro_comunicacao") return "amber";
  return "neutro";
}
