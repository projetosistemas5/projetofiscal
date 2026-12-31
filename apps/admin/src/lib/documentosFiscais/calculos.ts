import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";
import type {
  DashboardResumo,
  DistribuicaoStatus,
  EmissaoResumo,
  IndicadorSaude,
  PontoSerieEmissoes,
  RejeicaoResumo,
  StatusDocumentoFiscal,
} from "@/lib/types";
import { descreverSituacao, ehOcorrencia } from "./apresentacao";
import type { DocumentoFiscal, EventoFiscal, TentativaTransmissao } from "./types";

/**
 * Única fonte de cálculo dos indicadores operacionais (pedido explícito da
 * seção 10 do Etapa 5: "não duplicar regras de cálculo ou criar duas
 * fontes de informação para os mesmos indicadores"). Tanto o Dashboard
 * operacional novo (Etapa 5) quanto o Dashboard geral (Etapa 1,
 * app/dashboard/page.tsx) chamam esta mesma função sobre o mesmo dataset -
 * nunca há dois cálculos independentes de "taxa de autorização" ou
 * "distribuição por status" no painel.
 */

export interface FiltrosOperacionais {
  periodoInicio?: string;
  periodoFim?: string;
  empresaId?: string;
  estabelecimentoId?: string;
  sistemaComercialId?: string;
  ambiente?: AmbienteFiscalConfig;
  status?: StatusDocumentoFiscal;
  busca?: string;
}

export function filtrarDocumentos(documentos: DocumentoFiscal[], filtros: FiltrosOperacionais): DocumentoFiscal[] {
  const termo = filtros.busca?.trim().toLowerCase();
  return documentos.filter((doc) => {
    if (filtros.empresaId && doc.empresaId !== filtros.empresaId) return false;
    if (filtros.estabelecimentoId && doc.estabelecimentoId !== filtros.estabelecimentoId) return false;
    if (filtros.sistemaComercialId && doc.sistemaComercialId !== filtros.sistemaComercialId) return false;
    if (filtros.ambiente && doc.ambiente !== filtros.ambiente) return false;
    if (filtros.status && doc.status !== filtros.status) return false;
    if (filtros.periodoInicio && doc.solicitadoEm < filtros.periodoInicio) return false;
    if (filtros.periodoFim && doc.solicitadoEm > filtros.periodoFim) return false;
    if (termo) {
      const alvo = `${doc.numero} ${doc.chaveAcesso ?? ""}`.toLowerCase();
      if (!alvo.includes(termo)) return false;
    }
    return true;
  });
}

export interface IndicadoresOperacionais {
  totalDocumentos: number;
  autorizados: number;
  rejeitados: number;
  pendentes: number;
  comFalha: number;
  situacoesQueExigemVerificacao: number;
  cancelados: number;
  taxaAutorizacao: number;
  serieEmissoes: PontoSerieEmissoes[];
  distribuicaoStatus: DistribuicaoStatus[];
}

const ORDEM_STATUS: StatusDocumentoFiscal[] = [
  "pendente_retorno",
  "autorizado",
  "rejeitado",
  "erro_comunicacao",
  "situacao_desconhecida",
  "cancelado",
];

export function calcularIndicadoresOperacionais(documentos: DocumentoFiscal[]): IndicadoresOperacionais {
  const contagemPorStatus: Record<StatusDocumentoFiscal, number> = {
    pendente_retorno: 0,
    autorizado: 0,
    rejeitado: 0,
    cancelado: 0,
    erro_comunicacao: 0,
    situacao_desconhecida: 0,
  };
  const porDia = new Map<string, PontoSerieEmissoes>();

  for (const doc of documentos) {
    contagemPorStatus[doc.status] += 1;

    const dia = doc.solicitadoEm.slice(0, 10);
    const ponto = porDia.get(dia) ?? { data: dia, autorizados: 0, rejeitados: 0, erros: 0 };
    if (doc.status === "autorizado") ponto.autorizados += 1;
    else if (doc.status === "rejeitado") ponto.rejeitados += 1;
    else if (doc.status === "erro_comunicacao" || doc.status === "situacao_desconhecida") ponto.erros += 1;
    porDia.set(dia, ponto);
  }

  const totalDocumentos = documentos.length;
  const taxaAutorizacao = totalDocumentos === 0 ? 0 : Math.round((contagemPorStatus.autorizado / totalDocumentos) * 1000) / 10;

  return {
    totalDocumentos,
    autorizados: contagemPorStatus.autorizado,
    rejeitados: contagemPorStatus.rejeitado,
    pendentes: contagemPorStatus.pendente_retorno,
    comFalha: contagemPorStatus.erro_comunicacao,
    situacoesQueExigemVerificacao: contagemPorStatus.situacao_desconhecida,
    cancelados: contagemPorStatus.cancelado,
    taxaAutorizacao,
    serieEmissoes: Array.from(porDia.values()).sort((a, b) => a.data.localeCompare(b.data)),
    distribuicaoStatus: ORDEM_STATUS.map((status) => ({ status, total: contagemPorStatus[status] })),
  };
}

interface NomesPorId {
  nomeEmpresa: (id: string) => string;
  nomeEstabelecimento: (id: string) => string;
}

/**
 * Converte os indicadores operacionais (e o dataset de documentos) no
 * formato `DashboardResumo` já consumido pelos componentes do Dashboard
 * geral desde a Etapa 1 (StatCard, EmissoesChart, StatusDistribution,
 * UltimasEmissoesTable, RejeicoesRecentesList, AmbienteHealthPanel) - esses
 * componentes NÃO mudam; só a origem dos dados muda, do mock estático
 * (lib/mocks/dashboard.ts) para esta derivação real sobre dados fictícios.
 */
export function construirDashboardResumo(
  documentos: DocumentoFiscal[],
  totalEmpresas: number,
  totalEstabelecimentos: number,
  nomes: NomesPorId,
): DashboardResumo {
  const indicadores = calcularIndicadoresOperacionais(documentos);

  const ultimasEmissoes: EmissaoResumo[] = [...documentos]
    .filter((d) => d.chaveAcesso)
    .sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm))
    .slice(0, 5)
    .map((d) => ({
      id: d.id,
      chaveAcesso: d.chaveAcesso!,
      estabelecimento: nomes.nomeEstabelecimento(d.estabelecimentoId),
      status: d.status,
      valor: 21,
      emitidoEm: formatarDataHoraCurta(d.atualizadoEm),
    }));

  const rejeicoesRecentes: RejeicaoResumo[] = [...documentos]
    .filter((d) => d.status === "rejeitado")
    .sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm))
    .slice(0, 5)
    .map((d) => ({
      id: d.id,
      chaveAcesso: d.chaveAcesso ?? "—",
      estabelecimento: nomes.nomeEstabelecimento(d.estabelecimentoId),
      codigo: d.codigoRejeicao ?? "—",
      motivo: d.motivoRejeicao ?? "—",
      ocorridoEm: formatarDataHoraCurta(d.atualizadoEm),
    }));

  const indicadoresSaude: IndicadorSaude[] = [
    {
      label: "Comunicação com o ambiente simulado",
      estado: indicadores.comFalha > 0 ? "atencao" : "operacional",
      detalhe:
        indicadores.comFalha > 0
          ? `${indicadores.comFalha} documento(s) com falha de comunicação no período.`
          : "Nenhuma falha de comunicação registrada no período.",
    },
    {
      label: "Situações que exigem verificação",
      estado: indicadores.situacoesQueExigemVerificacao > 0 ? "atencao" : "operacional",
      detalhe:
        indicadores.situacoesQueExigemVerificacao > 0
          ? `${indicadores.situacoesQueExigemVerificacao} documento(s) com situação desconhecida - consulte antes de agir.`
          : "Nenhuma situação desconhecida pendente de verificação.",
    },
    {
      label: "Fila de documentos pendentes",
      estado: indicadores.pendentes > 5 ? "atencao" : "operacional",
      detalhe: `${indicadores.pendentes} documento(s) aguardando retorno do ambiente simulado.`,
    },
  ];

  return {
    totalEmpresas,
    totalEstabelecimentos,
    documentosNoMes: indicadores.totalDocumentos,
    autorizados: indicadores.autorizados,
    rejeitados: indicadores.rejeitados,
    pendentes: indicadores.pendentes,
    taxaSucesso: indicadores.taxaAutorizacao,
    serieEmissoes: indicadores.serieEmissoes,
    distribuicaoStatus: indicadores.distribuicaoStatus,
    ultimasEmissoes,
    rejeicoesRecentes,
    indicadoresSaude,
  };
}

function formatarDataHoraCurta(iso: string): string {
  const data = new Date(iso);
  return data.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export type TomEvento = "neutro" | "brand" | "red" | "amber" | "purple" | "sky";

export interface PassoLinhaDoTempo {
  id: string;
  titulo: string;
  descricao: string;
  dataHora: string;
  tom: TomEvento;
  origem: "reconstruido" | "evento_real";
}

/**
 * Linha do tempo de um único documento (seção 6). SEMPRE reconstruída a
 * partir dos próprios campos do documento + tentativas + eventos reais -
 * nunca inventa um passo incompatível com o fluxo implementado. Exemplo:
 * se `xmlGerado` é falso (rejeição XSD antes da montagem do XML), os
 * passos de assinatura/envio simplesmente não existem nesta linha do
 * tempo, porque de fato não aconteceram.
 */
export function construirLinhaDoTempo(
  documento: DocumentoFiscal,
  tentativas: TentativaTransmissao[],
  eventos: EventoFiscal[],
): PassoLinhaDoTempo[] {
  const passos: PassoLinhaDoTempo[] = [
    {
      id: `${documento.id}-recebida`,
      titulo: "Solicitação recebida",
      descricao: `Identificador de idempotência ${documento.identificadorIdempotencia}.`,
      dataHora: documento.solicitadoEm,
      tom: "neutro",
      origem: "reconstruido",
    },
  ];

  if (!documento.xmlGerado) {
    passos.push({
      id: `${documento.id}-validacao-falhou`,
      titulo: "Validação falhou (schema XSD)",
      descricao: documento.motivoRejeicao ?? "Falha de validação antes da geração do XML.",
      dataHora: documento.atualizadoEm,
      tom: "red",
      origem: "reconstruido",
    });
    return passos;
  }

  passos.push({
    id: `${documento.id}-xml`,
    titulo: "Validação realizada e XML gerado",
    descricao: "XML da NFC-e montado com sucesso.",
    dataHora: documento.solicitadoEm,
    tom: "neutro",
    origem: "reconstruido",
  });

  if (documento.xmlAssinado) {
    passos.push({
      id: `${documento.id}-assinatura`,
      titulo: "Assinatura (simulada) realizada",
      descricao: "Assinatura digital fictícia aplicada ao XML.",
      dataHora: documento.solicitadoEm,
      tom: "neutro",
      origem: "reconstruido",
    });
  }

  if (tentativas.length > 0) {
    for (const tentativa of tentativas) {
      passos.push({
        id: tentativa.id,
        titulo: `Tentativa de transmissão nº ${tentativa.tentativa}`,
        descricao: tentativa.resumo,
        dataHora: tentativa.enviadoEm,
        tom: tentativa.sucesso ? "brand" : "amber",
        origem: "reconstruido",
      });
    }
  } else if (documento.tentativasTransmissao > 0) {
    passos.push({
      id: `${documento.id}-envio-generico`,
      titulo: "Envio simulado ao ambiente de simulação",
      descricao: `${documento.tentativasTransmissao} tentativa(s) de transmissão registrada(s).`,
      dataHora: documento.atualizadoEm,
      tom: "neutro",
      origem: "reconstruido",
    });
  }

  switch (documento.status) {
    case "autorizado":
      passos.push({
        id: `${documento.id}-desfecho`,
        titulo: "Autorização recebida",
        descricao: `Protocolo ${documento.protocolo ?? "—"}.`,
        dataHora: documento.atualizadoEm,
        tom: "brand",
        origem: "reconstruido",
      });
      break;
    case "rejeitado":
      passos.push({
        id: `${documento.id}-desfecho`,
        titulo: "Rejeição recebida",
        descricao: `Código ${documento.codigoRejeicao ?? "—"}: ${documento.motivoRejeicao ?? "—"}`,
        dataHora: documento.atualizadoEm,
        tom: "red",
        origem: "reconstruido",
      });
      break;
    case "pendente_retorno":
      passos.push({
        id: `${documento.id}-desfecho`,
        titulo: "Aguardando retorno",
        descricao: "Ainda não há resposta do ambiente simulado.",
        dataHora: documento.atualizadoEm,
        tom: "sky",
        origem: "reconstruido",
      });
      break;
    case "erro_comunicacao":
      passos.push({
        id: `${documento.id}-desfecho`,
        titulo: "Erro de comunicação",
        descricao: documento.motivoErroComunicacao ?? "Falha de comunicação.",
        dataHora: documento.atualizadoEm,
        tom: "amber",
        origem: "reconstruido",
      });
      break;
    case "situacao_desconhecida":
      passos.push({
        id: `${documento.id}-desfecho`,
        titulo: "Situação desconhecida",
        descricao: documento.motivoErroComunicacao ?? "Resultado real desconhecido.",
        dataHora: documento.atualizadoEm,
        tom: "purple",
        origem: "reconstruido",
      });
      break;
    case "cancelado":
      passos.push({
        id: `${documento.id}-autorizado-antes-cancel`,
        titulo: "Autorização recebida",
        descricao: `Protocolo ${documento.protocolo ?? "—"}.`,
        dataHora: documento.atualizadoEm,
        tom: "brand",
        origem: "reconstruido",
      });
      break;
  }

  for (const evento of eventos) {
    passos.push({
      id: evento.id,
      titulo: "Cancelamento confirmado",
      descricao: `${evento.detalhe.justificativa} Protocolo de cancelamento: ${evento.detalhe.protocolo}.`,
      dataHora: evento.criadoEm,
      tom: "neutro",
      origem: "evento_real",
    });
  }

  return passos.sort((a, b) => a.dataHora.localeCompare(b.dataHora));
}

export interface EventoOperacional {
  id: string;
  tipo: "recebimento" | "autorizacao" | "rejeicao" | "pendente" | "erro_comunicacao" | "situacao_desconhecida" | "cancelamento";
  documentoId: string;
  empresaId: string;
  estabelecimentoId: string;
  sistemaComercialId: string;
  dataHora: string;
  resultado: string;
  descricao: string;
  origem: "reconstruido" | "evento_real";
}

const TIPO_POR_STATUS: Record<StatusDocumentoFiscal, EventoOperacional["tipo"]> = {
  autorizado: "autorizacao",
  rejeitado: "rejeicao",
  pendente_retorno: "pendente",
  erro_comunicacao: "erro_comunicacao",
  situacao_desconhecida: "situacao_desconhecida",
  cancelado: "autorizacao",
};

/**
 * Visão "achatada" (um evento por linha, cruzando documentos) usada na tela
 * de Eventos e Histórico (seção 8) - construída sobre a MESMA lógica da
 * linha do tempo (não duplica regra: reaproveita `descreverSituacao`), só
 * muda a forma de apresentação (lista cronológica filtrável em vez de uma
 * linha do tempo por documento). Documentado para não confundir com log
 * técnico interno: cada linha representa um marco de processamento fiscal,
 * nunca uma entrada de log de aplicação.
 */
export function construirEventosOperacionais(documentos: DocumentoFiscal[], eventos: EventoFiscal[]): EventoOperacional[] {
  const resultado: EventoOperacional[] = [];

  for (const doc of documentos) {
    resultado.push({
      id: `${doc.id}-recebimento`,
      tipo: "recebimento",
      documentoId: doc.id,
      empresaId: doc.empresaId,
      estabelecimentoId: doc.estabelecimentoId,
      sistemaComercialId: doc.sistemaComercialId,
      dataHora: doc.solicitadoEm,
      resultado: "Solicitação recebida",
      descricao: `Documento nº ${doc.numero}, série ${doc.serie}.`,
      origem: "reconstruido",
    });

    resultado.push({
      id: `${doc.id}-desfecho`,
      tipo: TIPO_POR_STATUS[doc.status],
      documentoId: doc.id,
      empresaId: doc.empresaId,
      estabelecimentoId: doc.estabelecimentoId,
      sistemaComercialId: doc.sistemaComercialId,
      dataHora: doc.atualizadoEm,
      resultado: doc.status === "cancelado" ? "Autorizado (posteriormente cancelado)" : TIPO_POR_STATUS[doc.status],
      descricao: descreverSituacao(doc),
      origem: "reconstruido",
    });
  }

  for (const evento of eventos) {
    resultado.push({
      id: evento.id,
      tipo: "cancelamento",
      documentoId: evento.documentoId,
      empresaId: documentos.find((d) => d.id === evento.documentoId)?.empresaId ?? "",
      estabelecimentoId: documentos.find((d) => d.id === evento.documentoId)?.estabelecimentoId ?? "",
      sistemaComercialId: documentos.find((d) => d.id === evento.documentoId)?.sistemaComercialId ?? "",
      dataHora: evento.criadoEm,
      resultado: "Cancelamento confirmado",
      descricao: evento.detalhe.justificativa,
      origem: "evento_real",
    });
  }

  return resultado.sort((a, b) => b.dataHora.localeCompare(a.dataHora));
}

export { ehOcorrencia };
