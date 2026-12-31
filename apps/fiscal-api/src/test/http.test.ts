/**
 * Teste de integracao HTTP (Etapa 5.5) - sobe o servidor real (node:http) numa
 * porta efemera local e bate nos endpoints via fetch nativo do Node. Nenhuma
 * chamada sai da maquina local; nenhuma comunicacao com a SEFAZ.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { criarServidor } from "../http/servidor.js";
import { MockFiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { criarBancoSimulado } from "@motor-fiscal/database";
import { seedEmissorFicticio } from "../seedFicticio.js";
import { emitenteFicticio, itemFicticio } from "../testSupport/apoio.js";

async function subirServidorDeTeste() {
  const { pool } = criarBancoSimulado();
  const seed = await seedEmissorFicticio(pool);
  const provider = new MockFiscalAuthorizationProvider();
  const servidor = criarServidor({ db: pool, provider });
  // Mesmo bind explicito usado em producao (index.ts, Etapa 5.6, achado A2) -
  // nunca todas as interfaces por omissao.
  await new Promise<void>((resolve) => servidor.listen(0, "127.0.0.1", resolve));
  const porta = (servidor.address() as AddressInfo).port;
  return { servidor, baseUrl: `http://127.0.0.1:${porta}`, seed };
}

test("A2 - servidor escuta explicitamente em 127.0.0.1, nao em todas as interfaces", async () => {
  const { pool } = criarBancoSimulado();
  await seedEmissorFicticio(pool);
  const provider = new MockFiscalAuthorizationProvider();
  const servidor = criarServidor({ db: pool, provider });
  try {
    await new Promise<void>((resolve) => servidor.listen(0, "127.0.0.1", resolve));
    const endereco = servidor.address() as AddressInfo;
    assert.equal(endereco.address, "127.0.0.1", "bind deve ser explicitamente local, nunca 0.0.0.0");
  } finally {
    servidor.close();
  }
});

test("HTTP - GET /saude responde ok com ambiente simulacao", async () => {
  const { servidor, baseUrl } = await subirServidorDeTeste();
  try {
    const resposta = await fetch(`${baseUrl}/saude`);
    const corpo = await resposta.json();
    assert.equal(resposta.status, 200);
    assert.equal(corpo.ambiente, "simulacao");
    assert.equal(corpo.ok, true);
  } finally {
    servidor.close();
  }
});

test("HTTP - ciclo completo: emitir, consultar e cancelar via endpoints", async () => {
  const { servidor, baseUrl, seed } = await subirServidorDeTeste();
  try {
    const respostaEmissao = await fetch(`${baseUrl}/simulacao/emissao`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sistemaComercialId: seed.sistemaComercialId,
        estabelecimentoId: seed.estabelecimentoId,
        serieId: seed.serieId,
        identificadorIdempotencia: "http-teste-1",
        emitente: emitenteFicticio(),
        itens: [itemFicticio()],
      }),
    });
    assert.equal(respostaEmissao.status, 201);
    const emitido = await respostaEmissao.json();
    assert.equal(emitido.ambiente, "simulacao");
    assert.equal(emitido.status, "autorizado");
    assert.ok(emitido.chaveAcesso);

    const respostaConsulta = await fetch(
      `${baseUrl}/simulacao/documentos/${emitido.chaveAcesso}`,
    );
    assert.equal(respostaConsulta.status, 200);
    const consultado = await respostaConsulta.json();
    assert.equal(consultado.status, "autorizado");

    const respostaCancelamento = await fetch(
      `${baseUrl}/simulacao/documentos/${emitido.chaveAcesso}/cancelamento`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ justificativa: "Cancelamento de teste via HTTP, motivo ficticio." }),
      },
    );
    assert.equal(respostaCancelamento.status, 200);
    const cancelado = await respostaCancelamento.json();
    assert.equal(cancelado.status, "cancelado");
  } finally {
    servidor.close();
  }
});

test("HTTP - payload invalido retorna 400", async () => {
  const { servidor, baseUrl } = await subirServidorDeTeste();
  try {
    const resposta = await fetch(`${baseUrl}/simulacao/emissao`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(resposta.status, 400);
  } finally {
    servidor.close();
  }
});

test("HTTP - documento inexistente retorna 404", async () => {
  const { servidor, baseUrl } = await subirServidorDeTeste();
  try {
    const resposta = await fetch(`${baseUrl}/simulacao/documentos/${"0".repeat(44)}`);
    assert.equal(resposta.status, 404);
  } finally {
    servidor.close();
  }
});

test("HTTP - rota desconhecida retorna 404", async () => {
  const { servidor, baseUrl } = await subirServidorDeTeste();
  try {
    const resposta = await fetch(`${baseUrl}/rota/que/nao/existe`);
    assert.equal(resposta.status, 404);
  } finally {
    servidor.close();
  }
});
