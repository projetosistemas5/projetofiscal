/**
 * Rotas da API de integracao /v1 do runtime OPERACIONAL (Etapa 4.2) - sessoes de configuracao
 * fiscal por link seguro e consulta de situacao fiscal. Fisicamente separado de rotasV1.ts
 * (montado so pela simulacao) - nunca importado por index.ts/servidor.ts/rotasV1.ts, montado
 * exclusivamente por indexOperacional.ts. Mesmo pipeline de autenticacao/autorizacao/limite de
 * requisicoes da API /v1 original (helpers reaproveitados de apoioHttpV1.ts/
 * limitadorRequisicoes.ts - nenhuma logica duplicada), so que contra dados REAIS (Supabase),
 * nunca contra a simulacao.
 *
 * `sistemaComercialId` de toda operacao vem EXCLUSIVAMENTE da identidade autenticada (API
 * Key) - nunca de um campo enviado pelo cliente (nenhuma rota aqui aceita esse campo no
 * corpo). `ambiente` da sessao e sempre resolvido no servico (configuracoes_fiscais.
 * ambiente_ativo), nunca recebido do sistema comercial.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { PgLike } from "@motor-fiscal/database";
import type { ProvedorKek } from "@motor-fiscal/fiscal-core";
import { enviarJson as enviarRespostaV1 } from "./respostaJson.js";
import { AMBIENTE_OPERACIONAL } from "../ambiente.js";
import { autenticarRequisicaoV1 } from "./autenticacaoV1.js";
import type { MotivoFalhaAutenticacao } from "../seguranca/apiKeys.js";
import { autorizarOperacaoHttp } from "../autorizacao/decisaoHttp.js";
import { idValido } from "./apoioHttpV1.js";
import { criarLimitador } from "./limitadorRequisicoes.js";
import {
  criarSessaoConfiguracao,
  consultarSessaoConfiguracao,
  cancelarSessaoConfiguracao,
  ChaveIdempotenciaInvalidaError,
  IdempotenciaConteudoDivergenteError,
  ConfiguracaoFiscalAusenteError,
  EstabelecimentoSemEmailError,
  SessaoConfiguracaoJaExistenteError,
  SessaoConfiguracaoNaoEncontradaError,
  SessaoConfiguracaoNaoCancelavelError,
} from "../servicos/sessoesConfiguracaoFiscal.js";
import { consultarSituacaoFiscal } from "../servicos/situacaoFiscal.js";

export interface ContextoServidorOperacional {
  db: PgLike;
  provedorKek: ProvedorKek;
  portalBaseUrl: string;
}

const MOTIVO_AUTENTICACAO_HTTP: Record<MotivoFalhaAutenticacao, string> = {
  cabecalho_ausente: "Cabeçalho Authorization ausente - use 'Authorization: Bearer <API Key>'.",
  formato_invalido: "Formato do cabeçalho Authorization inválido - use 'Authorization: Bearer <API Key>'.",
  chave_nao_encontrada: "API Key inválida.",
  chave_revogada: "Esta API Key foi revogada.",
  sistema_inativo: "O sistema comercial desta API Key está inativo.",
};

// Instancia PROPRIA (nunca compartilhada com rotasV1.ts - processos fisicos diferentes).
const limitador = criarLimitador();
const LIMITE_POR_IP = 60;
const LIMITE_POR_API_KEY = 120;
const JANELA_MS = 60_000;

export function _resetLimitadorOperacionalParaTestes(): void {
  limitador.resetar();
}

function enviar(res: ServerResponse, status: number, corpo: unknown): void {
  enviarRespostaV1(res, status, corpo, AMBIENTE_OPERACIONAL);
}

/** Traduz os erros de dominio conhecidos em respostas HTTP seguras - nunca expoe exceptions internas. */
function tratarErroConhecido(res: ServerResponse, erro: unknown): boolean {
  if (erro instanceof ChaveIdempotenciaInvalidaError) {
    enviar(res, 400, { erro: erro.message });
    return true;
  }
  if (erro instanceof ConfiguracaoFiscalAusenteError || erro instanceof EstabelecimentoSemEmailError) {
    enviar(res, 400, { erro: erro.message });
    return true;
  }
  if (erro instanceof IdempotenciaConteudoDivergenteError) {
    enviar(res, 409, { erro: erro.message, motivo: "chave_idempotencia_conteudo_divergente" });
    return true;
  }
  if (erro instanceof SessaoConfiguracaoJaExistenteError) {
    enviar(res, 409, {
      erro: erro.message,
      motivo: "sessao_ja_existente",
      sessaoExistente: erro.sessaoExistente,
    });
    return true;
  }
  if (erro instanceof SessaoConfiguracaoNaoEncontradaError) {
    enviar(res, 404, { erro: erro.message });
    return true;
  }
  if (erro instanceof SessaoConfiguracaoNaoCancelavelError) {
    enviar(res, 409, { erro: erro.message, situacaoAtual: erro.situacaoAtual });
    return true;
  }
  return false;
}

export async function rotearV1Operacional(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ContextoServidorOperacional,
  metodo: string,
  partes: string[],
  _url: URL,
): Promise<boolean> {
  const ip = req.socket.remoteAddress ?? "desconhecido";
  if (!limitador.permitir(`ip:${ip}`, LIMITE_POR_IP, JANELA_MS)) {
    enviar(res, 429, { erro: "Muitas requisições - tente novamente em instantes." });
    return true;
  }

  const autenticacao = await autenticarRequisicaoV1(req, ctx.db);
  if (!autenticacao.sucesso) {
    enviar(res, 401, { erro: MOTIVO_AUTENTICACAO_HTTP[autenticacao.motivo] });
    return true;
  }
  const { sistemaComercialId } = autenticacao.identidade;

  if (!limitador.permitir(`sc:${sistemaComercialId}`, LIMITE_POR_API_KEY, JANELA_MS)) {
    enviar(res, 429, { erro: "Muitas requisições para este sistema comercial - tente novamente em instantes." });
    return true;
  }

  // Todas as rotas desta etapa comecam com /v1/estabelecimentos/:id/...
  if (partes[1] !== "estabelecimentos" || partes.length < 3) {
    return false;
  }
  const estabelecimentoId = partes[2];
  if (!idValido(estabelecimentoId)) {
    enviar(res, 400, { erro: "Identificador de estabelecimento inválido." });
    return true;
  }

  try {
    // POST /v1/estabelecimentos/:id/configuracao/sessoes
    if (
      metodo === "POST" &&
      partes.length === 5 &&
      partes[3] === "configuracao" &&
      partes[4] === "sessoes"
    ) {
      const decisao = await autorizarOperacaoHttp(
        ctx.db,
        sistemaComercialId,
        estabelecimentoId,
        "solicitar_configuracao_fiscal",
      );
      if (!decisao.permitido) {
        enviar(res, decisao.status, { erro: decisao.erro });
        return true;
      }
      const chaveIdempotencia = req.headers["idempotency-key"];
      const resultado = await criarSessaoConfiguracao(ctx.db, ctx.provedorKek, ctx.portalBaseUrl, {
        estabelecimentoId,
        sistemaComercialId,
        chaveIdempotencia: Array.isArray(chaveIdempotencia) ? chaveIdempotencia[0] : chaveIdempotencia,
      });
      enviar(res, resultado.repeticao ? 200 : 201, resultado);
      return true;
    }

    // GET /v1/estabelecimentos/:id/configuracao/sessoes/:sessaoId
    if (
      metodo === "GET" &&
      partes.length === 6 &&
      partes[3] === "configuracao" &&
      partes[4] === "sessoes"
    ) {
      const sessaoId = partes[5];
      if (!idValido(sessaoId)) {
        enviar(res, 400, { erro: "Identificador de sessão inválido." });
        return true;
      }
      const decisao = await autorizarOperacaoHttp(
        ctx.db,
        sistemaComercialId,
        estabelecimentoId,
        "consultar_configuracoes_fiscais",
      );
      if (!decisao.permitido) {
        enviar(res, decisao.status, { erro: decisao.erro });
        return true;
      }
      const sessao = await consultarSessaoConfiguracao(ctx.db, estabelecimentoId, sessaoId);
      if (!sessao) {
        enviar(res, 404, { erro: "Sessão de configuração fiscal não encontrada." });
        return true;
      }
      enviar(res, 200, sessao);
      return true;
    }

    // POST /v1/estabelecimentos/:id/configuracao/sessoes/:sessaoId/cancelamento
    if (
      metodo === "POST" &&
      partes.length === 7 &&
      partes[3] === "configuracao" &&
      partes[4] === "sessoes" &&
      partes[6] === "cancelamento"
    ) {
      const sessaoId = partes[5];
      if (!idValido(sessaoId)) {
        enviar(res, 400, { erro: "Identificador de sessão inválido." });
        return true;
      }
      const decisao = await autorizarOperacaoHttp(
        ctx.db,
        sistemaComercialId,
        estabelecimentoId,
        "gerenciar_sessao_configuracao_fiscal",
      );
      if (!decisao.permitido) {
        enviar(res, decisao.status, { erro: decisao.erro });
        return true;
      }
      const sessao = await cancelarSessaoConfiguracao(ctx.db, estabelecimentoId, sessaoId);
      enviar(res, 200, sessao);
      return true;
    }

    // GET /v1/estabelecimentos/:id/situacao-fiscal
    if (metodo === "GET" && partes.length === 4 && partes[3] === "situacao-fiscal") {
      const decisao = await autorizarOperacaoHttp(
        ctx.db,
        sistemaComercialId,
        estabelecimentoId,
        "consultar_configuracoes_fiscais",
      );
      if (!decisao.permitido) {
        enviar(res, decisao.status, { erro: decisao.erro });
        return true;
      }
      const situacao = await consultarSituacaoFiscal(ctx.db, estabelecimentoId);
      if (!situacao) {
        enviar(res, 404, { erro: "Configuração fiscal não encontrada para este estabelecimento." });
        return true;
      }
      enviar(res, 200, situacao);
      return true;
    }
  } catch (erro) {
    if (tratarErroConhecido(res, erro)) {
      return true;
    }
    throw erro;
  }

  return false;
}
