/**
 * Testes de integracao HTTP da API /v1 (Etapa 6 - ver
 * docs/ETAPA_6_API_INTEGRACAO.md). Mesma convencao de test/http.test.ts:
 * servidor real (node:http) em porta efemera local, fetch nativo, nenhuma
 * chamada sai da maquina local. Cobre os 19 cenarios da secao 10 do pedido:
 * autenticacao (API Key valida/invalida/revogada, sistema inativo),
 * autorizacao de duas pernas (sem vinculo, com permissao, sem a operacao
 * concedida, padrao do grupo, excecao individual nos dois sentidos, grupo
 * arquivado, outra titularidade) e o fluxo fiscal completo (emissao,
 * idempotencia, consulta de solicitacao/documento/XML, cancelamento, erro).
 *
 * Reaproveita integralmente a infraestrutura de teste existente
 * (seedFicticio, criarServidor) - nunca reescreve os testes ja existentes de
 * test/http.test.ts e dos demais arquivos de test/.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  subirServidorDeTesteV1,
  cabecalhoAuth,
  criarApiKeyRevogada,
  definirSituacaoSistema,
  removerPermissao,
  colocarEstabelecimentoEmGrupo,
  definirPadraoGrupo,
  definirExcecaoEstabelecimento,
  criarEstabelecimentoNaoAutorizado,
  criarOutroSistemaComercialAutenticado,
} from "../testSupport/apoioV1.js";
import { revogarAutorizacao } from "../autorizacao/autorizacoesEstabelecimento.js";
import { emitenteFicticio, itemFicticio } from "../testSupport/apoio.js";

function corpoEmissao(ctx: { seed: { estabelecimentoId: string; serieId: string } }, overrides = {}) {
  return {
    sistemaComercialId: "00000000-0000-0000-0000-000000000000", // deve ser SEMPRE ignorado pela API
    estabelecimentoId: ctx.seed.estabelecimentoId,
    serieId: ctx.seed.serieId,
    identificadorIdempotencia: `v1-teste-${Math.random().toString(36).slice(2)}`,
    emitente: emitenteFicticio(),
    itens: [itemFicticio()],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Autenticacao
// ---------------------------------------------------------------------------

test("v1 - API Key valida acessa GET /v1/estabelecimentos (200)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const resposta = await fetch(`${baseUrl}/v1/estabelecimentos`, { headers: cabecalhoAuth(ctx.apiKey) });
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.estabelecimentos.length, 1);
    assert.equal(corpo.estabelecimentos[0].id, ctx.seed.estabelecimentoId);
  } finally {
    servidor.close();
  }
});

test("v1 - sem cabecalho Authorization retorna 401", async () => {
  const { servidor, baseUrl } = await subirServidorDeTesteV1();
  try {
    const resposta = await fetch(`${baseUrl}/v1/estabelecimentos`);
    assert.equal(resposta.status, 401);
  } finally {
    servidor.close();
  }
});

test("v1 - API Key invalida retorna 401", async () => {
  const { servidor, baseUrl } = await subirServidorDeTesteV1();
  try {
    const resposta = await fetch(`${baseUrl}/v1/estabelecimentos`, {
      headers: cabecalhoAuth("mf_v1_chave-que-nao-existe"),
    });
    assert.equal(resposta.status, 401);
  } finally {
    servidor.close();
  }
});

test("v1 - API Key revogada retorna 401", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const chaveRevogada = await criarApiKeyRevogada(ctx.db, ctx.seed.sistemaComercialId);
    const resposta = await fetch(`${baseUrl}/v1/estabelecimentos`, { headers: cabecalhoAuth(chaveRevogada) });
    assert.equal(resposta.status, 401);
  } finally {
    servidor.close();
  }
});

test("v1 - sistema comercial inativo retorna 401 mesmo com API Key originalmente valida", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    await definirSituacaoSistema(ctx.db, ctx.seed.sistemaComercialId, "inativo");
    const resposta = await fetch(`${baseUrl}/v1/estabelecimentos`, { headers: cabecalhoAuth(ctx.apiKey) });
    assert.equal(resposta.status, 401);
  } finally {
    servidor.close();
  }
});

// ---------------------------------------------------------------------------
// Autorizacao de duas pernas
// ---------------------------------------------------------------------------

test("v1 - sistema sem autorizacao para o estabelecimento retorna 404 (nunca revela a existencia)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    await revogarAutorizacao(ctx.db, ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId);
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(resposta.status, 404);
  } finally {
    servidor.close();
  }
});

test("v1 - sistema autorizado com a permissao acessa a configuracao fiscal (200)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.configuracao.estabelecimentoId, ctx.seed.estabelecimentoId);
  } finally {
    servidor.close();
  }
});

test("v1 - sistema autorizado mas SEM a operacao concedida retorna 403", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    await removerPermissao(ctx.db, ctx.seed.sistemaComercialId, "consultar_configuracoes_fiscais");
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(resposta.status, 403);
  } finally {
    servidor.close();
  }
});

test("v1 - padrao do grupo (liberando) autoriza estabelecimento agrupado sem excecao", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const grupoId = await colocarEstabelecimentoEmGrupo(ctx.db, ctx.seed.estabelecimentoId, "ativo");
    await definirPadraoGrupo(ctx.db, grupoId, "consultar_configuracoes_fiscais", true);
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(resposta.status, 200);
  } finally {
    servidor.close();
  }
});

test("v1 - excecao individual PERMITE mesmo com padrao do grupo bloqueando", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const grupoId = await colocarEstabelecimentoEmGrupo(ctx.db, ctx.seed.estabelecimentoId, "ativo");
    await definirPadraoGrupo(ctx.db, grupoId, "consultar_configuracoes_fiscais", false);
    await definirExcecaoEstabelecimento(ctx.db, ctx.seed.estabelecimentoId, "consultar_configuracoes_fiscais", true);
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(resposta.status, 200);
  } finally {
    servidor.close();
  }
});

test("v1 - excecao individual BLOQUEIA mesmo com padrao do grupo permitindo", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const grupoId = await colocarEstabelecimentoEmGrupo(ctx.db, ctx.seed.estabelecimentoId, "ativo");
    await definirPadraoGrupo(ctx.db, grupoId, "consultar_configuracoes_fiscais", true);
    await definirExcecaoEstabelecimento(ctx.db, ctx.seed.estabelecimentoId, "consultar_configuracoes_fiscais", false);
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(resposta.status, 403);
  } finally {
    servidor.close();
  }
});

test("v1 - grupo arquivado bloqueia mesmo com sistema autorizado e com a permissao propria", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    await colocarEstabelecimentoEmGrupo(ctx.db, ctx.seed.estabelecimentoId, "arquivado");
    const resposta = await fetch(
      `${baseUrl}/v1/estabelecimentos/${ctx.seed.estabelecimentoId}/configuracao`,
      { headers: cabecalhoAuth(ctx.apiKey) },
    );
    assert.equal(resposta.status, 403);
  } finally {
    servidor.close();
  }
});

test("v1 - tentativa de acessar estabelecimento de outra titularidade retorna 404", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const outroId = await criarEstabelecimentoNaoAutorizado(ctx.db, ctx.seed.empresaId);
    const resposta = await fetch(`${baseUrl}/v1/estabelecimentos/${outroId}/configuracao`, {
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(resposta.status, 404);
  } finally {
    servidor.close();
  }
});

// ---------------------------------------------------------------------------
// Fluxo fiscal: emissao, idempotencia, consulta, XML, cancelamento, erro
// ---------------------------------------------------------------------------

test("v1 - POST /v1/emissoes emite com sucesso (201) e ignora o sistemaComercialId do corpo", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const resposta = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpoEmissao(ctx)),
    });
    assert.equal(resposta.status, 201);
    const corpo = await resposta.json();
    assert.equal(corpo.status, "autorizado");
    assert.ok(corpo.chaveAcesso);

    const linha = await ctx.db.query<{ sistema_comercial_id: string }>(
      `SELECT sistema_comercial_id FROM solicitacoes_emissao WHERE id = $1`,
      [corpo.solicitacaoId],
    );
    assert.equal(
      linha.rows[0].sistema_comercial_id,
      ctx.seed.sistemaComercialId,
      "o sistemaComercialId persistido deve ser o da identidade autenticada, nunca o enviado no corpo",
    );
  } finally {
    servidor.close();
  }
});

test("v1 - POST /v1/emissoes sem autorizacao no estabelecimento retorna 404 antes de emitir", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    await revogarAutorizacao(ctx.db, ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId);
    const resposta = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpoEmissao(ctx)),
    });
    assert.equal(resposta.status, 404);
    const total = await ctx.db.query<{ total: string }>(`SELECT count(*)::text AS total FROM documentos_fiscais`);
    assert.equal(total.rows[0].total, "0", "nenhum documento deve ser criado quando a autorizacao falha");
  } finally {
    servidor.close();
  }
});

test("v1 - idempotencia: repetir a mesma solicitacao retorna 200 com o mesmo documento", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const corpo = corpoEmissao(ctx, { identificadorIdempotencia: "v1-idempotencia-fixa" });
    const primeira = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    assert.equal(primeira.status, 201);
    const resultadoPrimeira = await primeira.json();

    const segunda = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    assert.equal(segunda.status, 200);
    const resultadoSegunda = await segunda.json();
    assert.equal(resultadoSegunda.chaveAcesso, resultadoPrimeira.chaveAcesso);
    assert.equal(resultadoSegunda.reutilizadoPorIdempotencia, true);
  } finally {
    servidor.close();
  }
});

test("v1 - GET /v1/emissoes/:id consulta a propria solicitacao (200) e nao revela a de outro sistema (404)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const emissao = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpoEmissao(ctx)),
    });
    const { solicitacaoId } = await emissao.json();

    const consultaPropria = await fetch(`${baseUrl}/v1/emissoes/${solicitacaoId}`, {
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(consultaPropria.status, 200);
    const corpoPropria = await consultaPropria.json();
    assert.equal(corpoPropria.status, "autorizado");

    const outroSistema = await criarOutroSistemaComercialAutenticado(ctx.db, ctx.seed.empresaId);
    const consultaAlheia = await fetch(`${baseUrl}/v1/emissoes/${solicitacaoId}`, {
      headers: cabecalhoAuth(outroSistema.apiKey),
    });
    assert.equal(consultaAlheia.status, 404);
  } finally {
    servidor.close();
  }
});

test("v1 - GET /v1/documentos/:chave consulta o documento emitido (200)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const emissao = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpoEmissao(ctx)),
    });
    const { chaveAcesso } = await emissao.json();

    const resposta = await fetch(`${baseUrl}/v1/documentos/${chaveAcesso}`, {
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.status, "autorizado");
  } finally {
    servidor.close();
  }
});

test("v1 - GET /v1/documentos/:chave/xml devolve o XML de um documento autorizado (200)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const emissao = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpoEmissao(ctx)),
    });
    const { chaveAcesso } = await emissao.json();

    const resposta = await fetch(`${baseUrl}/v1/documentos/${chaveAcesso}/xml`, {
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.ok(typeof corpo.xml === "string" && corpo.xml.length > 0);
  } finally {
    servidor.close();
  }
});

test("v1 - GET /v1/documentos/:chave/xml retorna 409 quando o documento ainda nao esta autorizado", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const emissao = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpoEmissao(ctx, { cenarioSimulado: "rejeicao_781" })),
    });
    const emitido = await emissao.json();
    assert.equal(emitido.status, "rejeitado");

    const resposta = await fetch(`${baseUrl}/v1/documentos/${emitido.chaveAcesso}/xml`, {
      headers: cabecalhoAuth(ctx.apiKey),
    });
    assert.equal(resposta.status, 409);
  } finally {
    servidor.close();
  }
});

test("v1 - POST /v1/documentos/:chave/cancelamento cancela um documento autorizado (200)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const emissao = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify(corpoEmissao(ctx)),
    });
    const { chaveAcesso } = await emissao.json();

    const resposta = await fetch(`${baseUrl}/v1/documentos/${chaveAcesso}/cancelamento`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify({ justificativa: "Cancelamento de teste da API v1, motivo ficticio." }),
    });
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.status, "cancelado");
  } finally {
    servidor.close();
  }
});

test("v1 - documento/solicitacao/chave inexistente retorna 404 em todos os endpoints de consulta", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const chaveInexistente = "0".repeat(44);
    const idInexistente = "00000000-0000-0000-0000-000000000000";

    const respostas = await Promise.all([
      fetch(`${baseUrl}/v1/documentos/${chaveInexistente}`, { headers: cabecalhoAuth(ctx.apiKey) }),
      fetch(`${baseUrl}/v1/documentos/${chaveInexistente}/xml`, { headers: cabecalhoAuth(ctx.apiKey) }),
      fetch(`${baseUrl}/v1/emissoes/${idInexistente}`, { headers: cabecalhoAuth(ctx.apiKey) }),
    ]);
    for (const resposta of respostas) {
      assert.equal(resposta.status, 404);
    }
  } finally {
    servidor.close();
  }
});

test("v1 - payload invalido em POST /v1/emissoes retorna 400", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const resposta = await fetch(`${baseUrl}/v1/emissoes`, {
      method: "POST",
      headers: { ...cabecalhoAuth(ctx.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify({ estabelecimentoId: ctx.seed.estabelecimentoId }),
    });
    assert.equal(resposta.status, 400);
  } finally {
    servidor.close();
  }
});

test("v1 - rota /v1 desconhecida retorna 404", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    const resposta = await fetch(`${baseUrl}/v1/rota/inexistente`, { headers: cabecalhoAuth(ctx.apiKey) });
    assert.equal(resposta.status, 404);
  } finally {
    servidor.close();
  }
});

test("v1 - limitacao basica de requisicoes: muitas chamadas na mesma janela retornam 429", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTesteV1();
  try {
    let viu429 = false;
    for (let i = 0; i < 65; i++) {
      const resposta = await fetch(`${baseUrl}/v1/estabelecimentos`, { headers: cabecalhoAuth(ctx.apiKey) });
      if (resposta.status === 429) {
        viu429 = true;
        break;
      }
    }
    assert.ok(viu429, "deveria ter recebido 429 apos exceder o limite de requisicoes por IP na janela");
  } finally {
    servidor.close();
  }
});
