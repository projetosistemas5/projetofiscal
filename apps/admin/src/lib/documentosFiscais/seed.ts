import type { DocumentoFiscal, EventoFiscal, TentativaTransmissao } from "./types";

/**
 * Dados FICTÍCIOS de demonstração (Etapa 5) - array estático em memória,
 * SEM persistência em localStorage (ver nota em types.ts: este é um módulo
 * de monitoramento/consulta, não um cadastro editável). Gerado uma única
 * vez, de forma determinística (sem `Math.random()` nem `new Date()` sem
 * argumentos), para nunca produzir divergência entre render no servidor e
 * no cliente (mesmo cuidado de hidratação já seguido nas Etapas 1-4).
 *
 * Relações respeitadas: só existem documentos para combinações
 * estabelecimento+sistema comercial realmente autorizadas na Etapa 4
 * (AUTORIZACOES_SEED): estab-demo-1↔sistema-demo-1, estab-demo-2↔sistema-
 * demo-1, estab-demo-3↔sistema-demo-2. O sistema-demo-3 (sem nenhum
 * estabelecimento autorizado) não emite nenhum documento - consequência
 * natural dos dados já existentes, não um caso especial criado aqui.
 * estab-demo-4 (inativo, sem nenhuma autorização cadastrada) também não
 * aparece - evita inventar um vínculo que nunca existiu nas Etapas 2-4.
 */

const UF_CODIGO: Record<string, string> = { MG: "31", SP: "35", SC: "42" };

/**
 * Chave de acesso fictícia (44 dígitos) com a MESMA estrutura posicional de
 * uma chave real (UF + AAMM + CNPJ + modelo + série + número + tpEmis +
 * código numérico + DV), mas o DV e o código numérico são apenas
 * preenchimento determinístico - não é um cálculo fiscal real.
 */
function chaveFicticia(uf: string, cnpj: string, serie: string, numero: number, sequencia: number): string {
  const serieStr = serie.padStart(3, "0");
  const numeroStr = String(numero).padStart(9, "0");
  const codigoNumerico = String(10_000_000 + sequencia).padStart(8, "0").slice(0, 8);
  return `${UF_CODIGO[uf] ?? "31"}2512${cnpj}65${serieStr}${numeroStr}1${codigoNumerico}0`;
}

function protocoloFicticio(sequencia: number, sufixo: string): string {
  return `SIMULADO-${1765_000_000 + sequencia * 97}-${sufixo}`;
}

interface DocBase {
  id: string;
  empresaId: string;
  estabelecimentoId: string;
  sistemaComercialId: string;
  cnpjEstabelecimento: string;
  uf: string;
  serie: string;
  numero: number;
  solicitadoEm: string;
}

function documentoAutorizado(base: DocBase, seq: number, atrasoSegundos: number): DocumentoFiscal {
  const atualizadoEm = new Date(new Date(base.solicitadoEm).getTime() + atrasoSegundos * 1000).toISOString();
  return {
    id: base.id,
    solicitacaoId: `solicitacao-${base.id}`,
    identificadorIdempotencia: `idem-${base.id}`,
    empresaId: base.empresaId,
    estabelecimentoId: base.estabelecimentoId,
    sistemaComercialId: base.sistemaComercialId,
    modelo: "65",
    serie: base.serie,
    numero: base.numero,
    ambiente: "homologacao",
    status: "autorizado",
    chaveAcesso: chaveFicticia(base.uf, base.cnpjEstabelecimento, base.serie, base.numero, seq),
    protocolo: protocoloFicticio(seq, base.id.slice(-6)),
    codigoRejeicao: null,
    motivoRejeicao: null,
    origemRejeicao: null,
    cenarioSimulado: "autorizacao",
    motivoErroComunicacao: null,
    transmissaoPotencialmenteRealizada: null,
    xmlGerado: true,
    xmlAssinado: true,
    tentativasTransmissao: 1,
    solicitadoEm: base.solicitadoEm,
    atualizadoEm,
  };
}

function documentoRejeitadoProvedor(
  base: DocBase,
  seq: number,
  codigo: "781" | "9999",
  motivo: string,
  cenario: "rejeicao_781" | "rejeicao_ficticia_9999",
): DocumentoFiscal {
  const atualizadoEm = new Date(new Date(base.solicitadoEm).getTime() + 40_000).toISOString();
  return {
    id: base.id,
    solicitacaoId: `solicitacao-${base.id}`,
    identificadorIdempotencia: `idem-${base.id}`,
    empresaId: base.empresaId,
    estabelecimentoId: base.estabelecimentoId,
    sistemaComercialId: base.sistemaComercialId,
    modelo: "65",
    serie: base.serie,
    numero: base.numero,
    ambiente: "homologacao",
    status: "rejeitado",
    chaveAcesso: chaveFicticia(base.uf, base.cnpjEstabelecimento, base.serie, base.numero, seq),
    protocolo: null,
    codigoRejeicao: codigo,
    motivoRejeicao: motivo,
    origemRejeicao: "provedor_autorizacao",
    cenarioSimulado: cenario,
    motivoErroComunicacao: null,
    transmissaoPotencialmenteRealizada: null,
    xmlGerado: true,
    xmlAssinado: true,
    tentativasTransmissao: 1,
    solicitadoEm: base.solicitadoEm,
    atualizadoEm,
  };
}

export const DOCUMENTOS_SEED: DocumentoFiscal[] = [
  documentoAutorizado(
    {
      id: "doc-demo-1",
      empresaId: "emp-demo-1",
      estabelecimentoId: "estab-demo-1",
      sistemaComercialId: "sistema-demo-1",
      cnpjEstabelecimento: "11222333000181",
      uf: "MG",
      serie: "1",
      numero: 1035,
      solicitadoEm: "2025-12-15T12:10:00.000Z",
    },
    1,
    45,
  ),
  documentoRejeitadoProvedor(
    {
      id: "doc-demo-2",
      empresaId: "emp-demo-1",
      estabelecimentoId: "estab-demo-1",
      sistemaComercialId: "sistema-demo-1",
      cnpjEstabelecimento: "11222333000181",
      uf: "MG",
      serie: "1",
      numero: 1036,
      solicitadoEm: "2025-12-16T09:05:00.000Z",
    },
    2,
    "781",
    "Emissor não habilitado para emissão da NFC-e",
    "rejeicao_781",
  ),
  documentoRejeitadoProvedor(
    {
      id: "doc-demo-3",
      empresaId: "emp-demo-1",
      estabelecimentoId: "estab-demo-2",
      sistemaComercialId: "sistema-demo-1",
      cnpjEstabelecimento: "11222333000262",
      uf: "MG",
      serie: "1",
      numero: 2010,
      solicitadoEm: "2025-12-10T14:20:00.000Z",
    },
    3,
    "9999",
    "Rejeição fictícia de demonstração (código sem correspondência oficial na SEFAZ)",
    "rejeicao_ficticia_9999",
  ),
  {
    id: "doc-demo-4",
    solicitacaoId: "solicitacao-doc-demo-4",
    identificadorIdempotencia: "idem-doc-demo-4",
    empresaId: "emp-demo-1",
    estabelecimentoId: "estab-demo-1",
    sistemaComercialId: "sistema-demo-1",
    modelo: "65",
    serie: "1",
    numero: 1037,
    ambiente: "homologacao",
    status: "pendente_retorno",
    chaveAcesso: chaveFicticia("MG", "11222333000181", "1", 1037, 4),
    protocolo: null,
    codigoRejeicao: null,
    motivoRejeicao: null,
    origemRejeicao: null,
    cenarioSimulado: null,
    motivoErroComunicacao: null,
    transmissaoPotencialmenteRealizada: null,
    xmlGerado: true,
    xmlAssinado: true,
    tentativasTransmissao: 1,
    solicitadoEm: "2025-12-20T16:40:00.000Z",
    atualizadoEm: "2025-12-20T16:40:05.000Z",
  },
  {
    id: "doc-demo-5",
    solicitacaoId: "solicitacao-doc-demo-5",
    identificadorIdempotencia: "idem-doc-demo-5",
    empresaId: "emp-demo-2",
    estabelecimentoId: "estab-demo-3",
    sistemaComercialId: "sistema-demo-2",
    modelo: "65",
    serie: "1",
    numero: 410,
    ambiente: "homologacao",
    status: "erro_comunicacao",
    chaveAcesso: chaveFicticia("SP", "22333444000181", "1", 410, 5),
    protocolo: null,
    codigoRejeicao: null,
    motivoRejeicao: null,
    origemRejeicao: null,
    cenarioSimulado: "indisponivel",
    motivoErroComunicacao:
      "Ambiente simulado indisponível durante a tentativa de envio. Falha ocorreu antes da transmissão ser efetivamente enviada - esta solicitação é elegível para nova tentativa automática.",
    transmissaoPotencialmenteRealizada: false,
    xmlGerado: true,
    xmlAssinado: true,
    tentativasTransmissao: 2,
    solicitadoEm: "2025-12-18T11:00:00.000Z",
    atualizadoEm: "2025-12-18T11:04:30.000Z",
  },
  {
    id: "doc-demo-6",
    solicitacaoId: "solicitacao-doc-demo-6",
    identificadorIdempotencia: "idem-doc-demo-6",
    empresaId: "emp-demo-1",
    estabelecimentoId: "estab-demo-1",
    sistemaComercialId: "sistema-demo-1",
    modelo: "65",
    serie: "1",
    numero: 1038,
    ambiente: "homologacao",
    status: "situacao_desconhecida",
    chaveAcesso: chaveFicticia("MG", "11222333000181", "1", 1038, 6),
    protocolo: null,
    codigoRejeicao: null,
    motivoRejeicao: null,
    origemRejeicao: null,
    cenarioSimulado: "timeout",
    motivoErroComunicacao:
      "Tempo limite excedido aguardando resposta do ambiente simulado após o envio. Não há confirmação de que a transmissão foi ou não processada - requer consulta de situação antes de qualquer nova tentativa.",
    transmissaoPotencialmenteRealizada: true,
    xmlGerado: true,
    xmlAssinado: true,
    tentativasTransmissao: 3,
    solicitadoEm: "2025-12-19T20:15:00.000Z",
    atualizadoEm: "2025-12-19T20:21:40.000Z",
  },
  {
    id: "doc-demo-7",
    solicitacaoId: "solicitacao-doc-demo-7",
    identificadorIdempotencia: "idem-doc-demo-7",
    empresaId: "emp-demo-1",
    estabelecimentoId: "estab-demo-1",
    sistemaComercialId: "sistema-demo-1",
    modelo: "65",
    serie: "1",
    numero: 1030,
    ambiente: "homologacao",
    status: "cancelado",
    chaveAcesso: chaveFicticia("MG", "11222333000181", "1", 1030, 7),
    protocolo: protocoloFicticio(7, "demo7a"),
    codigoRejeicao: null,
    motivoRejeicao: null,
    origemRejeicao: null,
    cenarioSimulado: "autorizacao",
    motivoErroComunicacao: null,
    transmissaoPotencialmenteRealizada: null,
    xmlGerado: true,
    xmlAssinado: true,
    tentativasTransmissao: 1,
    solicitadoEm: "2025-12-05T09:00:00.000Z",
    atualizadoEm: "2025-12-08T10:00:00.000Z",
  },
  {
    id: "doc-demo-8",
    solicitacaoId: "solicitacao-doc-demo-8",
    identificadorIdempotencia: "idem-doc-demo-8",
    empresaId: "emp-demo-1",
    estabelecimentoId: "estab-demo-2",
    sistemaComercialId: "sistema-demo-1",
    modelo: "65",
    serie: "1",
    numero: 2011,
    ambiente: "homologacao",
    status: "rejeitado",
    chaveAcesso: null,
    protocolo: null,
    codigoRejeicao: "XSD",
    motivoRejeicao: "Falha de validação de schema (XSD) antes do envio ao ambiente simulado.",
    origemRejeicao: "validacao_xsd",
    cenarioSimulado: null,
    motivoErroComunicacao: null,
    transmissaoPotencialmenteRealizada: null,
    xmlGerado: false,
    xmlAssinado: false,
    tentativasTransmissao: 0,
    solicitadoEm: "2025-12-11T08:30:00.000Z",
    atualizadoEm: "2025-12-11T08:30:12.000Z",
  },
];

/**
 * Gerador determinístico de volume adicional (LCG simples, semente fixa) -
 * só para dar massa suficiente ao gráfico de "volume por período" e aos
 * filtros. Nunca usa `Math.random()`/`Date.now()`, por isso produz sempre a
 * mesma sequência no servidor e no cliente (sem risco de hidratação).
 */
function criarLcg(semente: number) {
  let estado = semente;
  return () => {
    estado = (estado * 1_103_515_245 + 12_345) % 2_147_483_648;
    return estado / 2_147_483_648;
  };
}

const PARES_AUTORIZADOS: Array<Omit<DocBase, "id" | "serie" | "numero" | "solicitadoEm">> = [
  {
    empresaId: "emp-demo-1",
    estabelecimentoId: "estab-demo-1",
    sistemaComercialId: "sistema-demo-1",
    cnpjEstabelecimento: "11222333000181",
    uf: "MG",
  },
  {
    empresaId: "emp-demo-1",
    estabelecimentoId: "estab-demo-2",
    sistemaComercialId: "sistema-demo-1",
    cnpjEstabelecimento: "11222333000262",
    uf: "MG",
  },
  {
    empresaId: "emp-demo-2",
    estabelecimentoId: "estab-demo-3",
    sistemaComercialId: "sistema-demo-2",
    cnpjEstabelecimento: "22333444000181",
    uf: "SP",
  },
];

function gerarDocumentosVolume(): DocumentoFiscal[] {
  const aleatorio = criarLcg(20_251_201);
  const documentos: DocumentoFiscal[] = [];
  const diaBaseMs = new Date("2025-12-01T00:00:00.000Z").getTime();

  for (let i = 0; i < 34; i++) {
    const par = PARES_AUTORIZADOS[Math.floor(aleatorio() * PARES_AUTORIZADOS.length)];
    const dia = Math.floor(aleatorio() * 20); // 0..19 -> 1 a 20 de dezembro/2025
    const horaSegundos = Math.floor(aleatorio() * 10 * 3600) + 8 * 3600; // entre 08h e 18h
    const solicitadoEm = new Date(diaBaseMs + dia * 86_400_000 + horaSegundos * 1000).toISOString();
    const numero = 3000 + i;
    const seq = 100 + i;
    const sorteio = aleatorio();

    const base: DocBase = {
      id: `doc-vol-${i + 1}`,
      ...par,
      serie: "1",
      numero,
      solicitadoEm,
    };

    if (sorteio < 0.72) {
      documentos.push(documentoAutorizado(base, seq, 30 + Math.floor(aleatorio() * 90)));
    } else if (sorteio < 0.85) {
      const fictícia = aleatorio() < 0.5;
      documentos.push(
        documentoRejeitadoProvedor(
          base,
          seq,
          fictícia ? "9999" : "781",
          fictícia
            ? "Rejeição fictícia de demonstração (código sem correspondência oficial na SEFAZ)"
            : "Emissor não habilitado para emissão da NFC-e",
          fictícia ? "rejeicao_ficticia_9999" : "rejeicao_781",
        ),
      );
    } else if (sorteio < 0.93) {
      documentos.push({
        id: base.id,
        solicitacaoId: `solicitacao-${base.id}`,
        identificadorIdempotencia: `idem-${base.id}`,
        empresaId: base.empresaId,
        estabelecimentoId: base.estabelecimentoId,
        sistemaComercialId: base.sistemaComercialId,
        modelo: "65",
        serie: base.serie,
        numero: base.numero,
        ambiente: "homologacao",
        status: "pendente_retorno",
        chaveAcesso: chaveFicticia(base.uf, base.cnpjEstabelecimento, base.serie, base.numero, seq),
        protocolo: null,
        codigoRejeicao: null,
        motivoRejeicao: null,
        origemRejeicao: null,
        cenarioSimulado: null,
        motivoErroComunicacao: null,
        transmissaoPotencialmenteRealizada: null,
        xmlGerado: true,
        xmlAssinado: true,
        tentativasTransmissao: 1,
        solicitadoEm: base.solicitadoEm,
        atualizadoEm: base.solicitadoEm,
      });
    } else if (sorteio < 0.98) {
      documentos.push({
        id: base.id,
        solicitacaoId: `solicitacao-${base.id}`,
        identificadorIdempotencia: `idem-${base.id}`,
        empresaId: base.empresaId,
        estabelecimentoId: base.estabelecimentoId,
        sistemaComercialId: base.sistemaComercialId,
        modelo: "65",
        serie: base.serie,
        numero: base.numero,
        ambiente: "homologacao",
        status: "erro_comunicacao",
        chaveAcesso: chaveFicticia(base.uf, base.cnpjEstabelecimento, base.serie, base.numero, seq),
        protocolo: null,
        codigoRejeicao: null,
        motivoRejeicao: null,
        origemRejeicao: null,
        cenarioSimulado: "indisponivel",
        motivoErroComunicacao: "Ambiente simulado indisponível durante o envio - elegível para nova tentativa automática.",
        transmissaoPotencialmenteRealizada: false,
        xmlGerado: true,
        xmlAssinado: true,
        tentativasTransmissao: 1 + Math.floor(aleatorio() * 2),
        solicitadoEm: base.solicitadoEm,
        atualizadoEm: new Date(new Date(base.solicitadoEm).getTime() + 120_000).toISOString(),
      });
    } else {
      documentos.push({
        id: base.id,
        solicitacaoId: `solicitacao-${base.id}`,
        identificadorIdempotencia: `idem-${base.id}`,
        empresaId: base.empresaId,
        estabelecimentoId: base.estabelecimentoId,
        sistemaComercialId: base.sistemaComercialId,
        modelo: "65",
        serie: base.serie,
        numero: base.numero,
        ambiente: "homologacao",
        status: "situacao_desconhecida",
        chaveAcesso: chaveFicticia(base.uf, base.cnpjEstabelecimento, base.serie, base.numero, seq),
        protocolo: null,
        codigoRejeicao: null,
        motivoRejeicao: null,
        origemRejeicao: null,
        cenarioSimulado: "timeout",
        motivoErroComunicacao:
          "Tempo limite excedido após o envio - resultado real desconhecido, requer consulta de situação.",
        transmissaoPotencialmenteRealizada: true,
        xmlGerado: true,
        xmlAssinado: true,
        tentativasTransmissao: 2 + Math.floor(aleatorio() * 2),
        solicitadoEm: base.solicitadoEm,
        atualizadoEm: new Date(new Date(base.solicitadoEm).getTime() + 400_000).toISOString(),
      });
    }
  }

  return documentos;
}

export const TODOS_DOCUMENTOS_SEED: DocumentoFiscal[] = [...DOCUMENTOS_SEED, ...gerarDocumentosVolume()];

export const TENTATIVAS_SEED: TentativaTransmissao[] = [
  {
    id: "tentativa-doc-demo-1-1",
    documentoId: "doc-demo-1",
    tentativa: 1,
    enviadoEm: "2025-12-15T12:10:40.000Z",
    sucesso: true,
    codigoRetorno: null,
    resumo: "Transmissão enviada ao ambiente simulado e autorizada na primeira tentativa.",
  },
  {
    id: "tentativa-doc-demo-2-1",
    documentoId: "doc-demo-2",
    tentativa: 1,
    enviadoEm: "2025-12-16T09:05:35.000Z",
    sucesso: false,
    codigoRetorno: "781",
    resumo: "Transmissão enviada e processada; retorno foi uma rejeição fiscal (código 781).",
  },
  {
    id: "tentativa-doc-demo-5-1",
    documentoId: "doc-demo-5",
    tentativa: 1,
    enviadoEm: "2025-12-18T11:01:00.000Z",
    sucesso: false,
    codigoRetorno: null,
    resumo: "Falha de comunicação antes do envio ser concluído (ambiente simulado indisponível).",
  },
  {
    id: "tentativa-doc-demo-5-2",
    documentoId: "doc-demo-5",
    tentativa: 2,
    enviadoEm: "2025-12-18T11:04:30.000Z",
    sucesso: false,
    codigoRetorno: null,
    resumo: "Segunda tentativa automática - ambiente simulado ainda indisponível.",
  },
  {
    id: "tentativa-doc-demo-6-1",
    documentoId: "doc-demo-6",
    tentativa: 1,
    enviadoEm: "2025-12-19T20:15:30.000Z",
    sucesso: false,
    codigoRetorno: null,
    resumo: "Envio realizado; nenhuma resposta recebida dentro do tempo limite (timeout).",
  },
  {
    id: "tentativa-doc-demo-6-2",
    documentoId: "doc-demo-6",
    tentativa: 2,
    enviadoEm: "2025-12-19T20:18:10.000Z",
    sucesso: false,
    codigoRetorno: null,
    resumo: "Nova tentativa automática; novamente sem resposta dentro do tempo limite.",
  },
  {
    id: "tentativa-doc-demo-6-3",
    documentoId: "doc-demo-6",
    tentativa: 3,
    enviadoEm: "2025-12-19T20:21:40.000Z",
    sucesso: false,
    codigoRetorno: null,
    resumo: "Terceira tentativa; situação permanece desconhecida - escalada para verificação manual.",
  },
];

export const EVENTOS_FISCAIS_SEED: EventoFiscal[] = [
  {
    id: "evento-doc-demo-7-1",
    documentoId: "doc-demo-7",
    tipoEvento: "cancelamento",
    detalhe: {
      protocolo: protocoloFicticio(7, "cancdemo"),
      justificativa: "Cancelamento solicitado pelo sistema comercial de origem dentro do prazo (demonstração).",
    },
    criadoEm: "2025-12-08T10:00:00.000Z",
  },
];
