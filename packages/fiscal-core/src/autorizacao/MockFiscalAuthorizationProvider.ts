/**
 * Implementacao SIMULADA do FiscalAuthorizationProvider (Etapa 5.5).
 *
 * Nenhuma linha deste arquivo se comunica com a SEFAZ, em nenhum ambiente.
 * Todo protocolo/resultado gerado aqui e explicitamente ficticio (prefixo
 * "SIMULADO-") - nunca no formato real de 15 digitos da SEFAZ, para que nunca
 * seja confundido com um protocolo de verdade em nenhum log/tela/teste.
 *
 * Codigos de rejeicao usados:
 * - '781' ("Emissor nao habilitado para emissao da NFC-e"): codigo REAL,
 *   confirmado por fonte primaria (NT 2023.002 v1.00, regra 1C17-38) -
 *   ver LEVANTAMENTO_TECNICO.md. Usado so para exercitar o caminho de rejeicao
 *   com um codigo que de fato existe no leiaute oficial.
 * - '9999' e '9998': FICTICIOS, nunca apresentados como oficiais - usados so
 *   para cenarios de teste adicionais, deixados claramente marcados como tal.
 */
import { randomUUID } from "node:crypto";
import type { FiscalAuthorizationProvider } from "./FiscalAuthorizationProvider.js";
import type {
  SolicitacaoAutorizacao,
  ResultadoAutorizacao,
  ConsultaSituacaoInput,
  ResultadoConsultaSituacao,
  CancelamentoInput,
  ResultadoCancelamento,
} from "./tipos.js";

interface EstadoDocumentoSimulado {
  status: "autorizado" | "rejeitado" | "cancelado";
  protocolo?: string;
  protocoloCancelamento?: string;
  codigo?: string;
  motivo?: string;
}

function gerarProtocoloFicticio(): string {
  return `SIMULADO-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

function aguardar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Etapa 5.8, achado M6 (RELATORIO_AUDITORIA_ETAPA_5_5.md): lancada quando
 * autorizar() recebe um cenarioSimulado que nao e nenhum dos valores de
 * CENARIOS_SIMULADOS. O TypeScript e o Zod (tiposApi.ts) ja impedem isso no
 * fluxo normal da API; a CHECK de documentos_fiscais.cenario_simulado
 * (schema.ts) ja impede um valor invalido de chegar a ser lido do banco. Esta
 * excecao e so a ultima camada de defesa, para um valor corrompido/injetado
 * que escape das duas anteriores (ex.: chamada direta do provider em
 * teste/codigo futuro) - NUNCA resolve silenciosamente para sucesso.
 */
export class CenarioSimuladoInvalidoError extends Error {
  constructor(valorRecebido: string) {
    super(
      `Cenario simulado desconhecido: "${valorRecebido}". Nao corresponde a ` +
        `nenhum valor de CENARIOS_SIMULADOS - recusado explicitamente, nunca ` +
        `tratado como autorizacao bem-sucedida.`,
    );
    this.name = "CenarioSimuladoInvalidoError";
  }
}

export class MockFiscalAuthorizationProvider implements FiscalAuthorizationProvider {
  private readonly estados = new Map<string, EstadoDocumentoSimulado>();

  async autorizar(input: SolicitacaoAutorizacao): Promise<ResultadoAutorizacao> {
    const cenario = input.cenarioSimulado ?? "autorizacao";

    switch (cenario) {
      case "timeout": {
        await aguardar(50);
        return {
          tipo: "erro_comunicacao",
          motivo: "Tempo limite excedido ao aguardar resposta do autorizador simulado (cenario de teste).",
          temporario: true,
          // A requisicao foi enviada; so a resposta nao chegou a tempo - o
          // autorizador pode ter processado mesmo assim. Desfecho desconhecido.
          transmissaoPotencialmenteRealizada: true,
        };
      }
      case "indisponivel": {
        return {
          tipo: "erro_comunicacao",
          motivo: "Autorizador simulado indisponivel (cenario de teste).",
          temporario: true,
          // O autorizador nunca foi alcancado - nada foi transmitido.
          transmissaoPotencialmenteRealizada: false,
        };
      }
      case "resposta_invalida": {
        return {
          tipo: "erro_comunicacao",
          motivo: "Resposta simulada invalida/incompleta recebida do autorizador (cenario de teste).",
          temporario: false,
          // Uma resposta FOI recebida (ainda que invalida/incompleta) - a
          // transmissao com certeza chegou ao autorizador; so nao sabemos
          // interpretar com seguranca o que ele decidiu.
          transmissaoPotencialmenteRealizada: true,
        };
      }
      case "rejeicao_781": {
        this.estados.set(input.chaveAcesso, {
          status: "rejeitado",
          codigo: "781",
          motivo: "Emissor nao habilitado para emissao da NFC-e",
        });
        return {
          tipo: "rejeitado",
          codigo: "781",
          motivo: "Emissor nao habilitado para emissao da NFC-e",
        };
      }
      case "rejeicao_ficticia_9999": {
        const motivo = "Rejeicao FICTICIA de teste - nao corresponde a nenhum codigo oficial da SEFAZ.";
        this.estados.set(input.chaveAcesso, { status: "rejeitado", codigo: "9999", motivo });
        return { tipo: "rejeitado", codigo: "9999", motivo };
      }
      case "autorizacao": {
        const protocolo = gerarProtocoloFicticio();
        const dhRecbto = new Date().toISOString();
        this.estados.set(input.chaveAcesso, { status: "autorizado", protocolo });
        return { tipo: "autorizado", protocolo, dhRecbto };
      }
      default: {
        // Etapa 5.8, achado M6: nunca resolver um cenario desconhecido para
        // sucesso (nem para rejeicao fiscal, nem para erro_comunicacao) -
        // lancar erro explicito. "cenario" ja e "never" aqui para o
        // TypeScript (os 6 valores validos de CenarioSimulado foram todos
        // tratados acima) - so alcancavel com um valor que escapou das
        // camadas de validacao anteriores.
        throw new CenarioSimuladoInvalidoError(cenario as string);
      }
    }
  }

  async consultarSituacao(input: ConsultaSituacaoInput): Promise<ResultadoConsultaSituacao> {
    const estado = this.estados.get(input.chaveAcesso);
    if (!estado) {
      return { tipo: "nao_encontrado" };
    }
    if (estado.status === "autorizado") {
      return { tipo: "autorizado", protocolo: estado.protocolo! };
    }
    if (estado.status === "cancelado") {
      return { tipo: "cancelado", protocoloCancelamento: estado.protocoloCancelamento! };
    }
    return { tipo: "rejeitado", codigo: estado.codigo!, motivo: estado.motivo! };
  }

  async cancelar(input: CancelamentoInput): Promise<ResultadoCancelamento> {
    if (input.cenarioSimulado === "timeout") {
      await aguardar(50);
      return {
        tipo: "erro_comunicacao",
        motivo: "Tempo limite excedido ao aguardar resposta do cancelamento simulado (cenario de teste).",
      };
    }
    if (input.cenarioSimulado === "indisponivel") {
      return {
        tipo: "erro_comunicacao",
        motivo: "Autorizador simulado indisponivel para cancelamento (cenario de teste).",
      };
    }

    const estado = this.estados.get(input.chaveAcesso);
    if (!estado) {
      return {
        tipo: "rejeitado",
        codigo: "9998",
        motivo: "FICTICIO: documento inexistente no autorizador simulado.",
      };
    }
    if (estado.status === "cancelado") {
      return {
        tipo: "rejeitado",
        codigo: "9998",
        motivo: "FICTICIO: documento ja cancelado anteriormente.",
      };
    }
    if (estado.status !== "autorizado") {
      return {
        tipo: "rejeitado",
        codigo: "9998",
        motivo: "FICTICIO: so e possivel cancelar um documento autorizado.",
      };
    }
    if (estado.protocolo !== input.protocoloAutorizacao) {
      return {
        tipo: "rejeitado",
        codigo: "9998",
        motivo: "FICTICIO: protocolo de autorizacao informado nao confere com o registrado.",
      };
    }

    const protocoloCancelamento = gerarProtocoloFicticio();
    estado.status = "cancelado";
    estado.protocoloCancelamento = protocoloCancelamento;
    return { tipo: "cancelado", protocolo: protocoloCancelamento };
  }
}
