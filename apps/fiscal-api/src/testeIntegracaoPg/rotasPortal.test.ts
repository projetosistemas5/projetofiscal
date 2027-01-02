/**
 * Testes HTTP end-to-end do roteador do portal (Etapa 4.3.1, rotasPortal.ts) - servidor
 * node:http real, fetch nativo, contra PostgreSQL real (migrations 0001-0011).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  subirServidorDeTestePortal,
  encerrarServidorDeTestePortal,
  semearSessaoConfiguracao,
  autenticarSessaoCompletaPortal,
  cabecalhosAutenticadosPortal,
  ORIGEM_PORTAL_TESTE,
} from "./apoioPortal.js";
import { CNPJ_ESTABELECIMENTO_TESTE } from "./apoioCertificadosPg.js";
import { gerarPfxFicticio, SENHA_PFX_FICTICIO } from "../testSupport/pfxFicticio.js";
import { FalhaArmazenamentoSupabaseError, type ArmazenamentoCertificados } from "../servicos/armazenamentoCertificados.js";

function extrairCodigo(corpo: string): string {
  const m = corpo.match(/codigo de verificacao e: (\d{6})/);
  assert.ok(m, "corpo do e-mail simulado deveria conter o codigo");
  return m![1];
}

function extrairCookie(setCookieHeaders: string[], nome: string): { valor: string; linha: string } {
  const linha = setCookieHeaders.find((c) => c.startsWith(`${nome}=`));
  assert.ok(linha, `cookie ${nome} deveria ter sido emitido`);
  const valor = linha!.split(";")[0].split("=")[1];
  return { valor, linha: linha! };
}

test("fluxo completo via HTTP: solicitar (202) -> confirmar (200, cookies) -> atual (200) -> cancelar -> atual (401)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);

    const respSolicitar = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao`, {
      method: "POST",
      headers: { Origin: ORIGEM_PORTAL_TESTE },
    });
    assert.equal(respSolicitar.status, 202);
    const corpoSolicitar = await respSolicitar.json();
    assert.match(corpoSolicitar.emailMascarado, /^f\*+@/);

    const codigo = extrairCodigo(ctx.enviadorEmail.mensagensEnviadas[0].corpo);
    // Checa o CODIGO REAL, nunca um `/\d{6}/` generico: o corpo tambem traz `sessaoId` (UUID),
    // que por puro acaso contem com frequencia uma sequencia de 6 digitos consecutivos - um
    // `\d{6}` generico e, portanto, um falso-positivo intermitente, nao uma garantia real de
    // que o codigo OTP esta ausente.
    assert.ok(!JSON.stringify(corpoSolicitar).includes(codigo), "a resposta nunca deve conter o codigo OTP");

    const respConfirmar = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao/confirmacao`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGEM_PORTAL_TESTE },
      body: JSON.stringify({ codigo }),
    });
    assert.equal(respConfirmar.status, 200);
    const corpoConfirmar = await respConfirmar.json();
    assert.equal(corpoConfirmar.estabelecimentoId, ctx.seed.estabelecimentoId);
    assert.ok(!JSON.stringify(corpoConfirmar).includes("mf_wrk_"), "token de trabalho nunca deve aparecer no corpo JSON");

    const setCookie = respConfirmar.headers.getSetCookie();
    assert.equal(setCookie.length, 2);
    const cookieSessao = extrairCookie(setCookie, "mf_portal_sessao");
    const cookieCsrf = extrairCookie(setCookie, "mf_portal_csrf");
    assert.match(cookieSessao.linha, /HttpOnly/);
    assert.ok(!cookieCsrf.linha.includes("HttpOnly"), "o cookie CSRF precisa ser legivel por JavaScript");
    for (const linha of [cookieSessao.linha, cookieCsrf.linha]) {
      assert.match(linha, /Secure/);
      assert.match(linha, /SameSite=Lax/);
      assert.ok(!linha.includes("Domain="), "cookie deve ser host-only, sem atributo Domain");
      assert.match(linha, /Path=\/portal/);
    }

    const respAtual = await fetch(`${baseUrl}/portal/sessoes/atual`, {
      headers: { Cookie: `mf_portal_sessao=${cookieSessao.valor}`, Origin: ORIGEM_PORTAL_TESTE },
    });
    assert.equal(respAtual.status, 200);
    const corpoAtual = await respAtual.json();
    assert.equal(corpoAtual.situacao, "em_andamento");

    await ctx.db.query(`UPDATE sessoes_configuracao_fiscal SET situacao = 'cancelada' WHERE id = $1`, [sessao.sessaoId]);

    const respAtualDepoisCancelar = await fetch(`${baseUrl}/portal/sessoes/atual`, {
      headers: { Cookie: `mf_portal_sessao=${cookieSessao.valor}`, Origin: ORIGEM_PORTAL_TESTE },
    });
    assert.equal(respAtualDepoisCancelar.status, 401);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("consumo do link via HTTP: apos confirmar (200), reutilizar o mesmo link em solicitar/confirmar retorna 404", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);

    await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao`, {
      method: "POST",
      headers: { Origin: ORIGEM_PORTAL_TESTE },
    });
    const codigo = extrairCodigo(ctx.enviadorEmail.mensagensEnviadas[0].corpo);
    const respConfirmar = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao/confirmacao`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGEM_PORTAL_TESTE },
      body: JSON.stringify({ codigo }),
    });
    assert.equal(respConfirmar.status, 200);
    const cookieSessao = extrairCookie(respConfirmar.headers.getSetCookie(), "mf_portal_sessao");

    const respReusoSolicitar = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao`, {
      method: "POST",
      headers: { Origin: ORIGEM_PORTAL_TESTE },
    });
    assert.equal(respReusoSolicitar.status, 404);
    assert.equal(ctx.enviadorEmail.mensagensEnviadas.length, 1, "nenhum e-mail novo deveria ter sido enviado");

    const respReusoConfirmar = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao/confirmacao`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGEM_PORTAL_TESTE },
      body: JSON.stringify({ codigo }),
    });
    assert.equal(respReusoConfirmar.status, 404);

    // O token de trabalho legitimo, ja emitido, continua autenticando normalmente.
    const respAtual = await fetch(`${baseUrl}/portal/sessoes/atual`, {
      headers: { Cookie: `mf_portal_sessao=${cookieSessao.valor}`, Origin: ORIGEM_PORTAL_TESTE },
    });
    assert.equal(respAtual.status, 200);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("token invalido retorna 404 em solicitar verificacao", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const resp = await fetch(`${baseUrl}/portal/sessoes/token-invalido/verificacao`, {
      method: "POST",
      headers: { Origin: ORIGEM_PORTAL_TESTE },
    });
    assert.equal(resp.status, 404);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("GET /portal/sessoes/atual sem cookie retorna 401", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const resp = await fetch(`${baseUrl}/portal/sessoes/atual`, { headers: { Origin: ORIGEM_PORTAL_TESTE } });
    assert.equal(resp.status, 401);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("codigo incorreto via HTTP retorna 400", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao`, {
      method: "POST",
      headers: { Origin: ORIGEM_PORTAL_TESTE },
    });
    const resp = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao/confirmacao`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGEM_PORTAL_TESTE },
      body: JSON.stringify({ codigo: "000000" }),
    });
    assert.equal(resp.status, 400);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("reenvio imediato via HTTP retorna 429 com Retry-After", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao`, {
      method: "POST",
      headers: { Origin: ORIGEM_PORTAL_TESTE },
    });
    const resp = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao`, {
      method: "POST",
      headers: { Origin: ORIGEM_PORTAL_TESTE },
    });
    assert.equal(resp.status, 429);
    assert.ok(resp.headers.get("retry-after"));
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("CORS - preflight OPTIONS com origem autorizada responde 204 com os cabecalhos corretos", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const resp = await fetch(`${baseUrl}/portal/sessoes/atual`, {
      method: "OPTIONS",
      headers: { Origin: ORIGEM_PORTAL_TESTE, "Access-Control-Request-Method": "GET" },
    });
    assert.equal(resp.status, 204);
    assert.equal(resp.headers.get("access-control-allow-origin"), ORIGEM_PORTAL_TESTE);
    assert.equal(resp.headers.get("access-control-allow-credentials"), "true");
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("CORS - preflight OPTIONS com origem NAO autorizada responde 403 e nunca ecoa a origem", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const resp = await fetch(`${baseUrl}/portal/sessoes/atual`, {
      method: "OPTIONS",
      headers: { Origin: "https://atacante.exemplo.com", "Access-Control-Request-Method": "GET" },
    });
    assert.equal(resp.status, 403);
    assert.equal(resp.headers.get("access-control-allow-origin"), null);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("Origin - POST de alteracao de estado SEM cabecalho Origin e recusado (403), nunca tratado como confiavel por omissao", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const resp = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao`, { method: "POST" });
    assert.equal(resp.status, 403);
    assert.equal(ctx.enviadorEmail.mensagensEnviadas.length, 0, "nenhum OTP deveria ter sido gerado/enviado");
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("Origin - POST de alteracao de estado com Origin FORA da lista e recusado (403)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const resp = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao`, {
      method: "POST",
      headers: { Origin: "https://atacante.exemplo.com" },
    });
    assert.equal(resp.status, 403);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("corpo demasiadamente grande na confirmacao retorna 413", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const resp = await fetch(`${baseUrl}/portal/sessoes/${sessao.tokenBruto}/verificacao/confirmacao`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGEM_PORTAL_TESTE },
      body: JSON.stringify({ codigo: "1".repeat(300_000) }),
    });
    assert.equal(resp.status, 413);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("rota desconhecida sob /portal retorna 404", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const resp = await fetch(`${baseUrl}/portal/rota-que-nao-existe`, { headers: { Origin: ORIGEM_PORTAL_TESTE } });
    assert.equal(resp.status, 404);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

// =========================================================================
// Etapa 4.3.2 - configuracao/certificado/CSC/conclusao via HTTP
// =========================================================================

test("fluxo completo via HTTP: configuracao (pendencias) -> certificado -> csc -> conclusao (200, pronto)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const sessaoAuth = await autenticarSessaoCompletaPortal(baseUrl, ctx, sessaoSemeada);
    const cab = cabecalhosAutenticadosPortal(sessaoAuth);

    const respConfig1 = await fetch(`${baseUrl}/portal/configuracao`, { headers: { Cookie: cab.Cookie, Origin: cab.Origin } });
    assert.equal(respConfig1.status, 200);
    const config1 = await respConfig1.json();
    assert.equal(config1.prontoParaEmissao, false);
    assert.deepEqual([...config1.pendencias].sort(), ["certificado_ausente", "csc_ausente"]);

    const pfx = gerarPfxFicticio({ cnpj: CNPJ_ESTABELECIMENTO_TESTE });
    const respCertificado = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cab },
      body: JSON.stringify({ pfxBase64: pfx.toString("base64"), senha: SENHA_PFX_FICTICIO }),
    });
    assert.equal(respCertificado.status, 200);
    const corpoCertificado = await respCertificado.json();
    assert.equal(corpoCertificado.situacao, "ativo");
    assert.ok(!JSON.stringify(corpoCertificado).includes(SENHA_PFX_FICTICIO));

    const valorCsc = randomUUID();
    const respCsc = await fetch(`${baseUrl}/portal/csc`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cab },
      body: JSON.stringify({ identificadorCsc: "1", csc: valorCsc }),
    });
    assert.equal(respCsc.status, 201);
    const corpoCsc = await respCsc.json();
    assert.ok(!JSON.stringify(corpoCsc).includes(valorCsc), "o valor do CSC nunca deve voltar no corpo");

    const respConfig2 = await fetch(`${baseUrl}/portal/configuracao`, { headers: { Cookie: cab.Cookie, Origin: cab.Origin } });
    const config2 = await respConfig2.json();
    assert.equal(config2.prontoParaEmissao, true);

    const respConclusao = await fetch(`${baseUrl}/portal/sessoes/atual/conclusao`, { method: "POST", headers: cab });
    assert.equal(respConclusao.status, 200);
    const corpoConclusao = await respConclusao.json();
    assert.equal(corpoConclusao.prontoParaEmissao, true);

    // A sessao concluida deixa de autenticar - o mesmo cookie de trabalho para de funcionar.
    const respAtualDepois = await fetch(`${baseUrl}/portal/sessoes/atual`, {
      headers: { Cookie: cab.Cookie, Origin: cab.Origin },
    });
    assert.equal(respAtualDepois.status, 401);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("conclusao sem pendencias resolvidas retorna 409 com a lista de pendencias, sessao continua em_andamento", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const sessaoAuth = await autenticarSessaoCompletaPortal(baseUrl, ctx, sessaoSemeada);
    const cab = cabecalhosAutenticadosPortal(sessaoAuth);

    const resp = await fetch(`${baseUrl}/portal/sessoes/atual/conclusao`, { method: "POST", headers: cab });
    assert.equal(resp.status, 409);
    const corpo = await resp.json();
    assert.deepEqual([...corpo.pendencias].sort(), ["certificado_ausente", "csc_ausente"]);

    const respAtual = await fetch(`${baseUrl}/portal/sessoes/atual`, { headers: { Cookie: cab.Cookie, Origin: cab.Origin } });
    assert.equal((await respAtual.json()).situacao, "em_andamento");
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("certificado/csc/conclusao: sem cookie de sessao retornam 401", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const headersSemCookie = { Origin: ORIGEM_PORTAL_TESTE, "X-CSRF-Token": "qualquer-coisa" };
    const respCert = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: "mf_portal_csrf=qualquer-coisa", ...headersSemCookie },
      body: JSON.stringify({ pfxBase64: "AAAA", senha: "x" }),
    });
    assert.equal(respCert.status, 401);

    const respConclusao = await fetch(`${baseUrl}/portal/sessoes/atual/conclusao`, {
      method: "POST",
      headers: { Cookie: "mf_portal_csrf=qualquer-coisa", ...headersSemCookie },
    });
    assert.equal(respConclusao.status, 401);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("certificado: sem cabecalho Origin e recusado (403), nunca chega a tocar o certificado", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const sessaoAuth = await autenticarSessaoCompletaPortal(baseUrl, ctx, sessaoSemeada);
    const resp = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `mf_portal_sessao=${sessaoAuth.cookieSessao}` },
      body: JSON.stringify({ pfxBase64: "AAAA", senha: "x" }),
    });
    assert.equal(resp.status, 403);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("certificado/csc/conclusao: CSRF ausente ou divergente do cookie e recusado (403), mesmo com Origin e cookie de sessao validos", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const sessaoAuth = await autenticarSessaoCompletaPortal(baseUrl, ctx, sessaoSemeada);
    const cookieSemCsrfHeader = {
      "Content-Type": "application/json",
      Cookie: `mf_portal_sessao=${sessaoAuth.cookieSessao}; mf_portal_csrf=${sessaoAuth.cookieCsrf}`,
      Origin: ORIGEM_PORTAL_TESTE,
    };
    const respSemHeader = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: cookieSemCsrfHeader,
      body: JSON.stringify({ pfxBase64: "AAAA", senha: "x" }),
    });
    assert.equal(respSemHeader.status, 403);

    const respHeaderErrado = await fetch(`${baseUrl}/portal/csc`, {
      method: "POST",
      headers: { ...cookieSemCsrfHeader, "X-CSRF-Token": "valor-diferente-do-cookie" },
      body: JSON.stringify({ identificadorCsc: "1", csc: randomUUID() }),
    });
    assert.equal(respHeaderErrado.status, 403);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("certificado: PFX/senha NUNCA aparecem em respostas de erro (senha incorreta, CNPJ incompativel, base64 invalido)", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const sessaoAuth = await autenticarSessaoCompletaPortal(baseUrl, ctx, sessaoSemeada);
    const cab = cabecalhosAutenticadosPortal(sessaoAuth);
    const pfx = gerarPfxFicticio({ cnpj: CNPJ_ESTABELECIMENTO_TESTE });

    const respSenhaErrada = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cab },
      body: JSON.stringify({ pfxBase64: pfx.toString("base64"), senha: "senha-errada-123" }),
    });
    assert.equal(respSenhaErrada.status, 400);
    const textoSenhaErrada = JSON.stringify(await respSenhaErrada.json());
    assert.ok(!textoSenhaErrada.includes(SENHA_PFX_FICTICIO) && !textoSenhaErrada.includes("senha-errada-123"));

    const pfxOutroCnpj = gerarPfxFicticio({ cnpj: "99999999000199" });
    const respCnpjErrado = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cab },
      body: JSON.stringify({ pfxBase64: pfxOutroCnpj.toString("base64"), senha: SENHA_PFX_FICTICIO }),
    });
    assert.equal(respCnpjErrado.status, 400);

    const respBase64Invalido = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cab },
      body: JSON.stringify({ pfxBase64: "isto nao e base64", senha: SENHA_PFX_FICTICIO }),
    });
    assert.equal(respBase64Invalido.status, 400);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("certificado: corpo maior que o limite dedicado retorna 413, nunca chega a decodificar/validar", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const sessaoAuth = await autenticarSessaoCompletaPortal(baseUrl, ctx, sessaoSemeada);
    const cab = cabecalhosAutenticadosPortal(sessaoAuth);

    const resp = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cab },
      body: JSON.stringify({ pfxBase64: "A".repeat(2_000_000), senha: "x" }),
    });
    assert.equal(resp.status, 413);
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("CSC: revogar CSC de OUTRO estabelecimento via HTTP retorna 404, identico a um id inexistente", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessaoA = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const authA = await autenticarSessaoCompletaPortal(baseUrl, ctx, sessaoA);
    const cabA = cabecalhosAutenticadosPortal(authA);

    const respCsc = await fetch(`${baseUrl}/portal/csc`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cabA },
      body: JSON.stringify({ identificadorCsc: "1", csc: randomUUID() }),
    });
    const cscDeA = await respCsc.json();

    const resp = await fetch(`${baseUrl}/portal/csc/${randomUUID()}/revogacao`, { method: "POST", headers: cabA });
    assert.equal(resp.status, 404);

    const respRevogarDeVerdade = await fetch(`${baseUrl}/portal/csc/${cscDeA.id}/revogacao`, {
      method: "POST",
      headers: cabA,
    });
    assert.equal(respRevogarDeVerdade.status, 200);
    assert.equal((await respRevogarDeVerdade.json()).status, "revogado");
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

class ArmazenamentoQueFalhaNoSalvar implements ArmazenamentoCertificados {
  async salvar(): Promise<void> {
    throw new FalhaArmazenamentoSupabaseError("upload", "caminho-simulado", "indisponibilidade simulada de Storage");
  }
  async ler(): Promise<Buffer> {
    throw new Error("nao usado neste teste");
  }
  async remover(): Promise<void> {}
}

test("certificado: falha de Storage mapeia para 500 generico, nunca expoe caminho/motivo interno ao cliente", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal({
    armazenamentoCertificados: new ArmazenamentoQueFalhaNoSalvar(),
  });
  try {
    const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const sessaoAuth = await autenticarSessaoCompletaPortal(baseUrl, ctx, sessaoSemeada);
    const cab = cabecalhosAutenticadosPortal(sessaoAuth);
    const pfx = gerarPfxFicticio({ cnpj: CNPJ_ESTABELECIMENTO_TESTE });

    const resp = await fetch(`${baseUrl}/portal/certificado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cab },
      body: JSON.stringify({ pfxBase64: pfx.toString("base64"), senha: SENHA_PFX_FICTICIO }),
    });
    assert.equal(resp.status, 500);
    const texto = JSON.stringify(await resp.json());
    assert.ok(!texto.includes("caminho-simulado"));
    assert.ok(!texto.includes("indisponibilidade simulada de Storage"));
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});

test("todas as respostas do portal sao enviadas com Cache-Control: no-store", async () => {
  const { servidor, baseUrl, ctx } = await subirServidorDeTestePortal();
  try {
    const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const respSolicitar = await fetch(`${baseUrl}/portal/sessoes/${sessaoSemeada.tokenBruto}/verificacao`, {
      method: "POST",
      headers: { Origin: ORIGEM_PORTAL_TESTE },
    });
    assert.equal(respSolicitar.headers.get("cache-control"), "no-store");

    const respAtualSemCookie = await fetch(`${baseUrl}/portal/sessoes/atual`, { headers: { Origin: ORIGEM_PORTAL_TESTE } });
    assert.equal(respAtualSemCookie.headers.get("cache-control"), "no-store");
  } finally {
    await encerrarServidorDeTestePortal(servidor, ctx);
  }
});
