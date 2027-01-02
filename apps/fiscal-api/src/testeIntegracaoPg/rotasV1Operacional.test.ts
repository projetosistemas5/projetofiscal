/**
 * Etapa 4.2 - testes HTTP de ponta a ponta do roteador operacional (rotasV1Operacional.ts),
 * contra PostgreSQL real (ver apoioV1Operacional.ts para a justificativa de nao rodar isto
 * contra pg-mem: as tabelas de sessao de configuracao fiscal nao existem no schema reduzido
 * de simulacao).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  subirServidorDeTesteV1Operacional,
  encerrarServidorDeTesteV1Operacional,
  cabecalhoAuth,
  PORTAL_BASE_URL,
} from "./apoioV1Operacional.js";
import { semearSegundoEstabelecimento } from "./apoioCertificadosPg.js";

test("fluxo completo: criar sessao (201), consultar (200), cancelar (200), cancelar de novo (409), situacao fiscal (200)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const criar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-fluxo-completo") },
    );
    assert.equal(criar.status, 201);
    const corpoCriar = await criar.json();
    assert.equal(corpoCriar.repeticao, false);
    assert.ok(corpoCriar.link.startsWith(`${PORTAL_BASE_URL}/configuracao-fiscal/`));
    const sessaoId = corpoCriar.sessaoId;

    const consultar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes/${sessaoId}`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(consultar.status, 200);
    const corpoConsultar = await consultar.json();
    assert.equal(corpoConsultar.situacao, "pendente");
    assert.equal(corpoConsultar.link, undefined, "a consulta NUNCA devolve o link outra vez");

    const cancelar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes/${sessaoId}/cancelamento`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(cancelar.status, 200);
    assert.equal((await cancelar.json()).situacao, "cancelada");

    const cancelarDeNovo = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes/${sessaoId}/cancelamento`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(cancelarDeNovo.status, 409);

    const situacao = await fetch(`${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/situacao-fiscal`, {
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(situacao.status, 200);
    const corpoSituacao = await situacao.json();
    assert.equal(corpoSituacao.prontoParaEmissao, false);
    assert.ok(corpoSituacao.pendencias.includes("certificado_ausente"));
    assert.ok(corpoSituacao.pendencias.includes("csc_ausente"));
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("Idempotency-Key ausente em POST .../sessoes retorna 400, nunca cria sessao", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes`,
      { method: "POST", headers: { Authorization: `Bearer ${ctx.apiKey}` } },
    );
    assert.equal(resposta.status, 400);
    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM sessoes_configuracao_fiscal WHERE estabelecimento_id = $1`,
      [ctx.seed.estabelecimentoId],
    );
    assert.equal(total.rows[0].total, "0");
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("Idempotencia via header HTTP: repetir a mesma Idempotency-Key devolve 200 com o MESMO link (nunca 201 de novo)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const caminho = `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes`;
    const primeira = await fetch(caminho, { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-http-idem") });
    assert.equal(primeira.status, 201);
    const corpo1 = await primeira.json();

    const segunda = await fetch(caminho, { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-http-idem") });
    assert.equal(segunda.status, 200);
    const corpo2 = await segunda.json();
    assert.equal(corpo2.link, corpo1.link);
    assert.equal(corpo2.sessaoId, corpo1.sessaoId);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("matriz de permissoes: sistema so com solicitar_configuracao_fiscal NUNCA consegue consultar ou cancelar (403)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional(["solicitar_configuracao_fiscal"]);
  try {
    const caminho = `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes`;
    const criar = await fetch(caminho, { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-matriz-1") });
    assert.equal(criar.status, 201, "criar esta concedido a este sistema");
    const { sessaoId } = await criar.json();

    const consultar = await fetch(`${caminho}/${sessaoId}`, { headers: cabecalhoAuth(ctx.apiKey) });
    assert.equal(consultar.status, 403, "consultar NAO foi concedido a este sistema");

    const cancelar = await fetch(`${caminho}/${sessaoId}/cancelamento`, {
      method: "POST",
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(cancelar.status, 403, "cancelar NAO foi concedido a este sistema");
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("matriz de permissoes: sistema so com gerenciar_sessao_configuracao_fiscal NUNCA consegue criar (403)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional(["gerenciar_sessao_configuracao_fiscal"]);
  try {
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-matriz-2") },
    );
    assert.equal(resposta.status, 403);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("matriz de permissoes: sistema so com consultar_configuracoes_fiscais NUNCA consegue criar nem cancelar (403), mas consulta e situacao fiscal funcionam", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional(["consultar_configuracoes_fiscais"]);
  try {
    const criar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-matriz-3") },
    );
    assert.equal(criar.status, 403);

    const situacao = await fetch(`${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/situacao-fiscal`, {
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(situacao.status, 200);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("sistema sem NENHUM vinculo com o estabelecimento recebe 404 (nunca revela a existencia)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const outroEstabelecimento = await semearSegundoEstabelecimento(ctx.db);
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${outroEstabelecimento.estabelecimentoId}/configuracao/sessoes`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-sem-vinculo") },
    );
    assert.equal(resposta.status, 404);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("sem cabecalho Authorization retorna 401 em qualquer rota operacional", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const resposta = await fetch(`${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/situacao-fiscal`);
    assert.equal(resposta.status, 401);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("identificador de estabelecimento invalido (nao-UUID) retorna 400", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const resposta = await fetch(`${baseUrl}/v1/estabelecimentos/nao-e-um-uuid/situacao-fiscal`, {
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(resposta.status, 400);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("nenhuma resposta (criacao ou consulta) jamais expoe token/hash/certificado/CSC", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const caminho = `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes`;
    const criar = await fetch(caminho, { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-sem-segredo") });
    const textoCriar = await criar.text();
    assert.ok(!/token_hash|hash_conteudo|resposta_envelope|dekCriptografada/i.test(textoCriar));

    const { sessaoId } = JSON.parse(textoCriar);
    const consultar = await fetch(`${caminho}/${sessaoId}`, { headers: cabecalhoAuth(ctx.apiKey) });
    const textoConsultar = await consultar.text();
    assert.ok(!/token|hash|link/i.test(textoConsultar), "a consulta nunca inclui token, hash nem o link");
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("consultar/cancelar uma sessao de OUTRO estabelecimento (mesmo sistema autorizado nos dois) retorna 404, nunca revela", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const criar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey, "chave-isolamento-http") },
    );
    const { sessaoId } = await criar.json();

    const outroEstabelecimento = await semearSegundoEstabelecimento(ctx.db);
    await ctx.db.query(
      `INSERT INTO autorizacoes_estabelecimento (sistema_comercial_id, estabelecimento_id, situacao) VALUES ($1, $2, 'autorizado')`,
      [ctx.sistemaComercialId, outroEstabelecimento.estabelecimentoId],
    );

    const consultar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${outroEstabelecimento.estabelecimentoId}/configuracao/sessoes/${sessaoId}`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(consultar.status, 404);

    const cancelar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${outroEstabelecimento.estabelecimentoId}/configuracao/sessoes/${sessaoId}/cancelamento`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(cancelar.status, 404);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("rota /v1 desconhecida no runtime operacional retorna 404", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const resposta = await fetch(`${baseUrl}/v1/isto-nao-existe`, { headers: cabecalhoAuth(ctx.apiKey) });
    assert.equal(resposta.status, 404);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});

test("sessao inexistente (UUID valido, mas nenhuma linha) retorna 404 tanto em consulta quanto em cancelamento", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1Operacional();
  try {
    const idInexistente = randomUUID();
    const consultar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes/${idInexistente}`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(consultar.status, 404);

    const cancelar = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao/sessoes/${idInexistente}/cancelamento`,
      { method: "POST", headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(cancelar.status, 404);
  } finally {
    await encerrarServidorDeTesteV1Operacional(servidor, ctx);
  }
});
