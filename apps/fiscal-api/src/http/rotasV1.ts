/**
 * Rotas da API de integracao /v1 (Etapa 6 - ver docs/ETAPA_6_API_INTEGRACAO.md).
 *
 * Camada FINA: so autenticacao, autorizacao, validacao de parametros/payload,
 * encaminhamento para os servicos ja existentes e padronizacao da resposta.
 * NUNCA reimplementa logica fiscal - emissao/numeracao/XML/assinatura/XSD/
 * provider continuam exclusivamente em servicos/emissao.ts, consulta.ts e
 * cancelamento.ts (chamados aqui sem nenhuma alteracao).
 *
 * Pipeline de toda rota protegida, nesta ordem (secao 4 do pedido da Etapa 6):
 * 1. autenticar a API Key (401 se falhar)
 * 2. (implicito no passo 1) confirmar chave ativa e sistema comercial ativo
 * 3. resolver o estabelecimento/recurso-alvo da requisicao
 * 4. avaliar a permissao operacional de duas pernas (autorizarOperacaoHttp) -
 *    404 se o sistema nao tem NENHUM vinculo com o estabelecimento (evita
 *    revelar se o recurso existe para quem nao tem relacao com ele), 403 se
 *    tem vinculo mas esta operacao especifica esta bloqueada.
 * 5. encaminhar para o servico existente e devolver resposta padronizada.
 *
 * O `sistemaComercialId` de toda operacao vem EXCLUSIVAMENTE da identidade
 * autenticada (API Key) - nunca de um campo enviado pelo cliente. Isso vale
 * mesmo quando o corpo da requisicao (POST /v1/emissoes) contem um campo de
 * mesmo nome: o valor do cliente e sempre sobrescrito antes de qualquer uso.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ContextoServidor } from "./servidor.js";
import { enviarJson as enviarRespostaV1 } from "./respostaJson.js";
import { autenticarRequisicaoV1 } from "./autenticacaoV1.js";
import type { MotivoFalhaAutenticacao } from "../seguranca/apiKeys.js";
import { autorizarOperacaoHttp } from "../autorizacao/decisaoHttp.js";
import {
  listarEstabelecimentosAcessiveis,
  consultarConfiguracaoFiscal,
} from "../servicos/estabelecimentosApi.js";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { consultarSituacaoPorChave } from "../servicos/consulta.js";
import { cancelarDocumentoSimulado } from "../servicos/cancelamento.js";
import {
  buscarEstabelecimentoDoDocumentoPorChave,
  consultarSolicitacaoPorId,
  buscarXmlPorChave,
} from "../servicos/consultaApiV1.js";

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function idValido(v: unknown): v is string {
  return typeof v === "string" && RE_UUID.test(v);
}

const MOTIVO_AUTENTICACAO_HTTP: Record<MotivoFalhaAutenticacao, string> = {
  cabecalho_ausente: "Cabeçalho Authorization ausente - use 'Authorization: Bearer <API Key>'.",
  formato_invalido: "Formato do cabeçalho Authorization inválido - use 'Authorization: Bearer <API Key>'.",
  chave_nao_encontrada: "API Key inválida.",
  chave_revogada: "Esta API Key foi revogada.",
  sistema_inativo: "O sistema comercial desta API Key está inativo.",
};

/**
 * Limite basico de tamanho de payload (secao 9 do pedido) - 256 KiB e
 * generoso para o payload fiscal de uma NFC-e simulada (poucos itens), mas
 * barra envios anomalos antes de chegarem ao parse JSON/Zod.
 */
const LIMITE_BODY_BYTES = 256 * 1024;

const CORPO_GRANDE_DEMAIS = Symbol("corpo-grande-demais");

async function lerCorpoJsonV1(req: IncomingMessage): Promise<unknown | typeof CORPO_GRANDE_DEMAIS> {
  const pedacos: Buffer[] = [];
  let total = 0;
  for await (const pedaco of req) {
    total += (pedaco as Buffer).length;
    if (total > LIMITE_BODY_BYTES) {
      return CORPO_GRANDE_DEMAIS;
    }
    pedacos.push(pedaco as Buffer);
  }
  if (pedacos.length === 0) return {};
  const texto = Buffer.concat(pedacos).toString("utf-8");
  if (texto.trim().length === 0) return {};
  return JSON.parse(texto);
}

/**
 * Limitacao basica de requisicoes (secao 9) - janela fixa em memoria de
 * processo, sem dependencia externa (ambiente local, sem servicos pagos).
 * Duas chaves de limite independentes: por IP (protege a propria autenticacao
 * contra tentativas de adivinhar uma API Key) e por API Key ja autenticada
 * (protege o motor fiscal de uso excessivo por um unico sistema comercial).
 * Limitacao conhecida, aceita e documentada (nao escondida): em memoria de
 * processo - reinicia ao reiniciar o processo e nao e compartilhada entre
 * multiplas instancias; suficiente para o ambiente local desta etapa, mas
 * precisaria de um armazenamento compartilhado (ex.: Redis) antes de rodar
 * com mais de uma instancia em producao.
 */
const janelasPorChave = new Map<string, { contagem: number; inicioJanelaMs: number }>();

function dentroDoLimite(chave: string, limite: number, janelaMs: number): boolean {
  const agora = Date.now();
  const janela = janelasPorChave.get(chave);
  if (!janela || agora - janela.inicioJanelaMs >= janelaMs) {
    janelasPorChave.set(chave, { contagem: 1, inicioJanelaMs: agora });
    return true;
  }
  if (janela.contagem >= limite) {
    return false;
  }
  janela.contagem += 1;
  return true;
}

const LIMITE_POR_IP = 60;
const LIMITE_POR_API_KEY = 120;
const JANELA_MS = 60_000;

/**
 * Uso EXCLUSIVO de testes automatizados (ver testSupport/apoioV1.ts): limpa
 * as janelas de limitacao de requisicoes entre testes, para que o limite
 * acumulado por um teste anterior (mesmo IP de loopback, mesmo processo
 * `node --test`) nunca derrube um teste que nao tem nada a ver com limitacao
 * de requisicoes.
 */
export function _resetLimitadorParaTestes(): void {
  janelasPorChave.clear();
}

/**
 * Trata uma requisicao cujo primeiro segmento de caminho e "v1". Devolve
 * `true` se a rota foi reconhecida (e ja respondida) - o chamador (rotear(),
 * em servidor.ts) devolve 404 quando o retorno e `false`. Erros lancados aqui
 * (ZodError, ConflitoIdempotenciaError, DocumentoNaoAutorizadoError, etc.)
 * atravessam para o tratamento central em servidor.ts - nenhum try/catch
 * proprio.
 */
export async function rotearV1(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ContextoServidor,
  metodo: string,
  partes: string[],
  _url: URL,
): Promise<boolean> {
  const ip = req.socket.remoteAddress ?? "desconhecido";
  if (!dentroDoLimite(`ip:${ip}`, LIMITE_POR_IP, JANELA_MS)) {
    enviarRespostaV1(res, 429, { erro: "Muitas requisições - tente novamente em instantes." });
    return true;
  }

  const autenticacao = await autenticarRequisicaoV1(req, ctx.db);
  if (!autenticacao.sucesso) {
    enviarRespostaV1(res, 401, { erro: MOTIVO_AUTENTICACAO_HTTP[autenticacao.motivo] });
    return true;
  }
  const { sistemaComercialId } = autenticacao.identidade;

  if (!dentroDoLimite(`sc:${sistemaComercialId}`, LIMITE_POR_API_KEY, JANELA_MS)) {
    enviarRespostaV1(res, 429, { erro: "Muitas requisições para este sistema comercial - tente novamente em instantes." });
    return true;
  }

  // GET /v1/estabelecimentos
  if (metodo === "GET" && partes.length === 2 && partes[1] === "estabelecimentos") {
    const estabelecimentos = await listarEstabelecimentosAcessiveis(ctx.db, sistemaComercialId);
    enviarRespostaV1(res, 200, { estabelecimentos });
    return true;
  }

  // GET /v1/estabelecimentos/:id/configuracao
  if (
    metodo === "GET" &&
    partes.length === 4 &&
    partes[1] === "estabelecimentos" &&
    partes[3] === "configuracao"
  ) {
    const estabelecimentoId = partes[2];
    if (!idValido(estabelecimentoId)) {
      enviarRespostaV1(res, 400, { erro: "Identificador de estabelecimento inválido." });
      return true;
    }
    const decisao = await autorizarOperacaoHttp(
      ctx.db,
      sistemaComercialId,
      estabelecimentoId,
      "consultar_configuracoes_fiscais",
    );
    if (!decisao.permitido) {
      enviarRespostaV1(res, decisao.status, { erro: decisao.erro });
      return true;
    }
    const configuracao = await consultarConfiguracaoFiscal(ctx.db, estabelecimentoId);
    if (!configuracao) {
      enviarRespostaV1(res, 404, { erro: "Configuração fiscal não encontrada para este estabelecimento." });
      return true;
    }
    enviarRespostaV1(res, 200, { configuracao });
    return true;
  }

  // POST /v1/emissoes
  if (metodo === "POST" && partes.length === 2 && partes[1] === "emissoes") {
    const corpoBruto = await lerCorpoJsonV1(req);
    if (corpoBruto === CORPO_GRANDE_DEMAIS) {
      enviarRespostaV1(res, 400, { erro: "Corpo da requisição excede o tamanho máximo permitido." });
      return true;
    }
    const corpoObjeto =
      typeof corpoBruto === "object" && corpoBruto !== null ? (corpoBruto as Record<string, unknown>) : {};
    const estabelecimentoId = corpoObjeto.estabelecimentoId;
    if (!idValido(estabelecimentoId)) {
      enviarRespostaV1(res, 400, { erro: "estabelecimentoId é obrigatório e deve ser um UUID válido." });
      return true;
    }
    const decisao = await autorizarOperacaoHttp(ctx.db, sistemaComercialId, estabelecimentoId, "emitir_nfce");
    if (!decisao.permitido) {
      enviarRespostaV1(res, decisao.status, { erro: decisao.erro });
      return true;
    }
    // sistemaComercialId do corpo (se houver) e SEMPRE descartado aqui -
    // nunca determina identidade, so a API Key autenticada acima determina.
    const corpoFinal = { ...corpoObjeto, sistemaComercialId };
    const resultado = await emitirDocumentoSimulado(ctx.db, ctx.provider, corpoFinal);
    const status = resultado.status === "processando" ? 202 : resultado.reutilizadoPorIdempotencia ? 200 : 201;
    enviarRespostaV1(res, status, resultado);
    return true;
  }

  // GET /v1/emissoes/:solicitacaoId
  if (metodo === "GET" && partes.length === 3 && partes[1] === "emissoes") {
    const solicitacaoId = partes[2];
    if (!idValido(solicitacaoId)) {
      enviarRespostaV1(res, 400, { erro: "Identificador de solicitação inválido." });
      return true;
    }
    const solicitacao = await consultarSolicitacaoPorId(ctx.db, solicitacaoId);
    // Nunca revela a existencia da solicitacao de outro sistema comercial -
    // mesma resposta de "nao encontrada" tanto para id inexistente quanto
    // para id de outro sistema comercial.
    if (!solicitacao.encontrada || solicitacao.sistemaComercialId !== sistemaComercialId) {
      enviarRespostaV1(res, 404, { erro: "Solicitação não encontrada." });
      return true;
    }
    const decisao = await autorizarOperacaoHttp(
      ctx.db,
      sistemaComercialId,
      solicitacao.estabelecimentoId as string,
      "consultar_situacao_emissao",
    );
    if (!decisao.permitido) {
      enviarRespostaV1(res, decisao.status, { erro: decisao.erro });
      return true;
    }
    enviarRespostaV1(res, 200, {
      solicitacaoId,
      documentoId: solicitacao.documentoId,
      chaveAcesso: solicitacao.chaveAcesso,
      status: solicitacao.status,
      protocolo: solicitacao.protocolo,
      codigoRejeicao: solicitacao.codigoRejeicao,
      motivoRejeicao: solicitacao.motivoRejeicao,
    });
    return true;
  }

  // GET /v1/documentos/:chaveAcesso
  if (metodo === "GET" && partes.length === 3 && partes[1] === "documentos") {
    const chaveAcesso = decodeURIComponent(partes[2]);
    const estabelecimentoId = await buscarEstabelecimentoDoDocumentoPorChave(ctx.db, chaveAcesso);
    if (!estabelecimentoId) {
      enviarRespostaV1(res, 404, { erro: "Documento não encontrado." });
      return true;
    }
    const decisao = await autorizarOperacaoHttp(
      ctx.db,
      sistemaComercialId,
      estabelecimentoId,
      "consultar_documentos_fiscais",
    );
    if (!decisao.permitido) {
      enviarRespostaV1(res, decisao.status, { erro: decisao.erro });
      return true;
    }
    const situacao = await consultarSituacaoPorChave(ctx.db, chaveAcesso);
    enviarRespostaV1(res, 200, situacao);
    return true;
  }

  // GET /v1/documentos/:chaveAcesso/xml
  if (metodo === "GET" && partes.length === 4 && partes[1] === "documentos" && partes[3] === "xml") {
    const chaveAcesso = decodeURIComponent(partes[2]);
    const doc = await buscarXmlPorChave(ctx.db, chaveAcesso);
    if (!doc.encontrado) {
      enviarRespostaV1(res, 404, { erro: "Documento não encontrado." });
      return true;
    }
    const decisao = await autorizarOperacaoHttp(
      ctx.db,
      sistemaComercialId,
      doc.estabelecimentoId as string,
      "consultar_xml",
    );
    if (!decisao.permitido) {
      enviarRespostaV1(res, decisao.status, { erro: decisao.erro });
      return true;
    }
    if (doc.status !== "autorizado" || !doc.xmlAssinado) {
      enviarRespostaV1(res, 409, {
        erro: "Este documento ainda não está autorizado - o XML assinado só está disponível após a autorização.",
        status: doc.status,
      });
      return true;
    }
    enviarRespostaV1(res, 200, { chaveAcesso, status: doc.status, xml: doc.xmlAssinado });
    return true;
  }

  // POST /v1/documentos/:chaveAcesso/cancelamento
  if (
    metodo === "POST" &&
    partes.length === 4 &&
    partes[1] === "documentos" &&
    partes[3] === "cancelamento"
  ) {
    const chaveAcesso = decodeURIComponent(partes[2]);
    const estabelecimentoId = await buscarEstabelecimentoDoDocumentoPorChave(ctx.db, chaveAcesso);
    if (!estabelecimentoId) {
      enviarRespostaV1(res, 404, { erro: "Documento não encontrado." });
      return true;
    }
    const decisao = await autorizarOperacaoHttp(
      ctx.db,
      sistemaComercialId,
      estabelecimentoId,
      "solicitar_cancelamento",
    );
    if (!decisao.permitido) {
      enviarRespostaV1(res, decisao.status, { erro: decisao.erro });
      return true;
    }
    const corpoBruto = await lerCorpoJsonV1(req);
    if (corpoBruto === CORPO_GRANDE_DEMAIS) {
      enviarRespostaV1(res, 400, { erro: "Corpo da requisição excede o tamanho máximo permitido." });
      return true;
    }
    const resultado = await cancelarDocumentoSimulado(ctx.db, ctx.provider, chaveAcesso, corpoBruto);
    enviarRespostaV1(res, resultado.encontrado ? 200 : 404, resultado);
    return true;
  }

  return false;
}
