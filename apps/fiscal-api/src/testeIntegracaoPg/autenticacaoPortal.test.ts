/**
 * Testes de servico (sem HTTP) da autenticacao do portal (Etapa 4.3.1) - contra PostgreSQL
 * real (migrations 0001-0011). Cobre o que HTTP-level nao precisa repetir: manipulacao direta
 * de timestamps no banco para simular passagem de tempo (intervalo minimo de reenvio, OTP
 * expirado, sessao expirada) sem esperar de verdade.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
  semearSegundoEstabelecimento,
  type ContextoCertificadosPgReal,
} from "./apoioCertificadosPg.js";
import { semearSessaoConfiguracao } from "./apoioPortal.js";
import { criarProvedorOtpHmacComSegredoUnico } from "../seguranca/otpHmac.js";
import { criarEnviadorDeEmailSimulado } from "../servicos/emailPortal.js";
import {
  solicitarOtp,
  confirmarOtp,
  autenticarSessaoTrabalho,
  TokenSessaoInvalidoError,
  OtpNaoSolicitadoError,
  OtpExpiradoError,
  OtpIncorretoError,
  OtpTentativasEsgotadasError,
  OtpReenvioLimiteError,
  OtpReenvioMuitoRapidoError,
  TokenTrabalhoInvalidoError,
} from "../servicos/autenticacaoPortal.js";

async function novoContexto(): Promise<ContextoCertificadosPgReal> {
  return montarContextoCertificadosPgReal();
}

function novoProvedorEEmail() {
  return { provedorOtpHmac: criarProvedorOtpHmacComSegredoUnico(randomBytes(32), 1), enviadorEmail: criarEnviadorDeEmailSimulado() };
}

function extrairCodigo(corpo: string): string {
  const codigo = corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
  assert.ok(codigo, "o corpo simulado deveria conter o codigo de 6 digitos");
  return codigo!;
}

test("token do link inexistente (garbage) e rejeitado com TokenSessaoInvalidoError", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    await assert.rejects(
      () => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, "token-que-nunca-existiu"),
      TokenSessaoInvalidoError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("fluxo completo: solicitar -> confirmar com codigo correto -> token de trabalho autentica", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);

    const resp = await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    assert.equal(resp.sessaoId, sessao.sessaoId);
    assert.match(resp.emailMascarado, /^f\*+@estabelecimento-teste\.local$/);

    assert.equal(enviadorEmail.mensagensEnviadas.length, 1);
    const corpo = enviadorEmail.mensagensEnviadas[0].corpo;
    const codigo = corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
    assert.ok(codigo, "o corpo simulado deveria conter o codigo de 6 digitos");

    const confirmado = await confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo);
    assert.equal(confirmado.sessaoId, sessao.sessaoId);
    assert.equal(confirmado.estabelecimentoId, ctx.seed.estabelecimentoId);
    assert.equal(confirmado.ambiente, "homologacao");
    assert.ok(confirmado.tokenTrabalho.length > 20);

    const autenticada = await autenticarSessaoTrabalho(ctx.db, confirmado.tokenTrabalho);
    assert.equal(autenticada.sessaoId, sessao.sessaoId);
    assert.equal(autenticada.situacao, "em_andamento");

    // O token do link NAO deve mais funcionar como credencial de trabalho.
    await assert.rejects(() => autenticarSessaoTrabalho(ctx.db, sessao.tokenBruto), TokenTrabalhoInvalidoError);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("consumo do link - apos confirmacao, o MESMO link nao pode mais solicitar novo OTP (nenhum e-mail novo enviado)", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigo = extrairCodigo(enviadorEmail.mensagensEnviadas[0].corpo);
    await confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo);

    assert.equal(enviadorEmail.mensagensEnviadas.length, 1);
    await assert.rejects(
      () => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto),
      TokenSessaoInvalidoError,
    );
    assert.equal(enviadorEmail.mensagensEnviadas.length, 1, "nenhum e-mail novo deveria ter sido enviado");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("consumo do link - apos confirmacao, o MESMO link nao pode confirmar OTP novamente", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigo = extrairCodigo(enviadorEmail.mensagensEnviadas[0].corpo);
    await confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo);

    // Mesmo reapresentando o codigo que acabou de funcionar (ja marcado verificado_em), a
    // rejeicao precisa ocorrer pelo consumo do LINK, nao so por o codigo ja estar usado.
    await assert.rejects(
      () => confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo),
      TokenSessaoInvalidoError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("consumo do link - tentativa de reuso nao altera token_trabalho_hash nem identidade_verificada_em ja gravados", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigo = extrairCodigo(enviadorEmail.mensagensEnviadas[0].corpo);
    const confirmado = await confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo);

    const antes = await ctx.db.query<{ token_trabalho_hash: string; identidade_verificada_em: string }>(
      `SELECT token_trabalho_hash, identidade_verificada_em FROM sessoes_configuracao_fiscal WHERE id = $1`,
      [sessao.sessaoId],
    );

    await assert.rejects(() => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto), TokenSessaoInvalidoError);
    await assert.rejects(
      () => confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo),
      TokenSessaoInvalidoError,
    );

    const depois = await ctx.db.query<{ token_trabalho_hash: string; identidade_verificada_em: string }>(
      `SELECT token_trabalho_hash, identidade_verificada_em FROM sessoes_configuracao_fiscal WHERE id = $1`,
      [sessao.sessaoId],
    );
    assert.equal(depois.rows[0].token_trabalho_hash, antes.rows[0].token_trabalho_hash);
    // node-postgres devolve timestamptz como objetos Date - comparar pelo instante (getTime()),
    // nunca por referencia (duas instancias de Date com o mesmo instante nao sao `===`).
    assert.equal(
      new Date(depois.rows[0].identidade_verificada_em).getTime(),
      new Date(antes.rows[0].identidade_verificada_em).getTime(),
    );

    // E o token de trabalho legitimo continua autenticando normalmente.
    const autenticada = await autenticarSessaoTrabalho(ctx.db, confirmado.tokenTrabalho);
    assert.equal(autenticada.sessaoId, sessao.sessaoId);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("consumo do link - tentativa de reuso registra evento tentativa_reuso_token com consumido=true", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigo = extrairCodigo(enviadorEmail.mensagensEnviadas[0].corpo);
    await confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo);

    await assert.rejects(() => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto), TokenSessaoInvalidoError);

    const eventos = await ctx.db.query<{ detalhe: { situacao: string; consumido: boolean } }>(
      `SELECT detalhe FROM eventos_sessao_configuracao_fiscal
        WHERE sessao_id = $1 AND tipo_evento = 'tentativa_reuso_token'
        ORDER BY criado_em DESC LIMIT 1`,
      [sessao.sessaoId],
    );
    assert.equal(eventos.rows.length, 1);
    assert.equal(eventos.rows[0].detalhe.situacao, "em_andamento");
    assert.equal(eventos.rows[0].detalhe.consumido, true);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("consumo do link - duas confirmacoes CONCORRENTES com o mesmo codigo: exatamente uma gera token de trabalho, a outra e rejeitada", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigo = extrairCodigo(enviadorEmail.mensagensEnviadas[0].corpo);

    const resultados = await Promise.allSettled([
      confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo),
      confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo),
    ]);

    const sucesso = resultados.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<
      Awaited<ReturnType<typeof confirmarOtp>>
    >[];
    const falhas = resultados.filter((r) => r.status === "rejected") as PromiseRejectedResult[];

    assert.equal(sucesso.length, 1, "exatamente uma das duas confirmacoes concorrentes deve ter sucesso");
    assert.equal(falhas.length, 1);
    assert.ok(falhas[0].reason instanceof TokenSessaoInvalidoError || falhas[0].reason instanceof OtpNaoSolicitadoError);

    const r = await ctx.db.query<{ token_trabalho_hash: string }>(
      `SELECT token_trabalho_hash FROM sessoes_configuracao_fiscal WHERE id = $1`,
      [sessao.sessaoId],
    );
    assert.ok(r.rows[0].token_trabalho_hash, "deveria existir exatamente um token de trabalho gravado");

    const autenticada = await autenticarSessaoTrabalho(ctx.db, sucesso[0].value.tokenTrabalho);
    assert.equal(autenticada.sessaoId, sessao.sessaoId);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("confirmar sem ter solicitado OTP antes lanca OtpNaoSolicitadoError", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await assert.rejects(() => confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, "123456"), OtpNaoSolicitadoError);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("codigo incorreto e rejeitado e incrementa tentativas - persiste mesmo apos o erro", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);

    await assert.rejects(() => confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, "000000"), OtpIncorretoError);

    const r = await ctx.db.query<{ tentativas: number }>(
      `SELECT tentativas FROM codigos_verificacao_identidade WHERE sessao_id = $1`,
      [sessao.sessaoId],
    );
    assert.equal(r.rows[0].tentativas, 1);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("esgotamento das 5 tentativas bloqueia mesmo o codigo correto, ate um novo ser solicitado", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigoCorreto = enviadorEmail.mensagensEnviadas[0].corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
    assert.ok(codigoCorreto);

    for (let i = 0; i < 5; i++) {
      await assert.rejects(() => confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, "999999"), OtpIncorretoError);
    }
    // A 6a tentativa, mesmo com o codigo CORRETO, e recusada - o limite ja foi atingido.
    await assert.rejects(
      () => confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigoCorreto),
      OtpTentativasEsgotadasError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("OTP expirado e rejeitado com OtpExpiradoError (expira_em forcado para o passado)", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigo = enviadorEmail.mensagensEnviadas[0].corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];

    await ctx.db.query(`UPDATE codigos_verificacao_identidade SET expira_em = now() WHERE sessao_id = $1`, [
      sessao.sessaoId,
    ]);

    await assert.rejects(() => confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo), OtpExpiradoError);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("reenvio antes do intervalo minimo e rejeitado com OtpReenvioMuitoRapidoError", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    await assert.rejects(
      () => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto),
      OtpReenvioMuitoRapidoError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("reenvio apos o intervalo minimo invalida o codigo anterior e gera um novo - o antigo para de funcionar", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigoAntigo = enviadorEmail.mensagensEnviadas[0].corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];

    // Simula que o intervalo minimo ja passou, sem esperar de verdade - `expira_em` e
    // recalculada JUNTO (nunca sozinha `criado_em`), para nao violar o CHECK de janela
    // maxima (expira_em <= criado_em + 10 minutos) ao mover `criado_em` para o passado.
    await ctx.db.query(
      `UPDATE codigos_verificacao_identidade
          SET criado_em = now() - interval '2 minutes', expira_em = now() + interval '5 minutes'
        WHERE sessao_id = $1`,
      [sessao.sessaoId],
    );

    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigoNovo = enviadorEmail.mensagensEnviadas[1].corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
    assert.notEqual(codigoAntigo, codigoNovo);

    // O codigo ANTIGO nao e mais o "vivo" - a confirmacao com ele e tratada como incorreta.
    await assert.rejects(() => confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigoAntigo), OtpIncorretoError);
    // O codigo NOVO funciona normalmente.
    const confirmado = await confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigoNovo);
    assert.ok(confirmado.tokenTrabalho);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("limite de 5 reenvios por sessao e respeitado - nunca decresce, mesmo com codigos ja invalidados", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    for (let i = 0; i < 5; i++) {
      await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
      await ctx.db.query(
        `UPDATE codigos_verificacao_identidade
            SET criado_em = now() - interval '2 minutes', expira_em = now() + interval '5 minutes'
          WHERE sessao_id = $1`,
        [sessao.sessaoId],
      );
    }
    await assert.rejects(
      () => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto),
      OtpReenvioLimiteError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("sessao cancelada apos autenticacao deixa de autenticar o token de trabalho imediatamente", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigo = enviadorEmail.mensagensEnviadas[0].corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
    const confirmado = await confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo);

    await autenticarSessaoTrabalho(ctx.db, confirmado.tokenTrabalho); // ainda funciona

    await ctx.db.query(`UPDATE sessoes_configuracao_fiscal SET situacao = 'cancelada' WHERE id = $1`, [sessao.sessaoId]);

    await assert.rejects(() => autenticarSessaoTrabalho(ctx.db, confirmado.tokenTrabalho), TokenTrabalhoInvalidoError);
    await assert.rejects(
      () => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto),
      TokenSessaoInvalidoError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("sessao expirada (expira_em no passado) deixa de autenticar, tanto pelo link quanto pelo token de trabalho", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto);
    const codigo = enviadorEmail.mensagensEnviadas[0].corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
    const confirmado = await confirmarOtp(ctx.db, provedorOtpHmac, sessao.tokenBruto, codigo);

    // `criado_em + 1ms` (nunca `now()` puro, nunca `now() - X`): garante `expira_em > criado_em`
    // (CHECK sessoes_configuracao_fiscal_expiracao_valida) e, ao mesmo tempo, fica seguramente
    // no passado quando a checagem de `sessaoAutenticavel` (alguns ms/consultas depois) roda -
    // evita tanto violar o CHECK quanto um empate de timing com `now()`.
    await ctx.db.query(
      `UPDATE sessoes_configuracao_fiscal SET expira_em = criado_em + interval '1 millisecond' WHERE id = $1`,
      [sessao.sessaoId],
    );

    await assert.rejects(() => autenticarSessaoTrabalho(ctx.db, confirmado.tokenTrabalho), TokenTrabalhoInvalidoError);
    await assert.rejects(
      () => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto),
      TokenSessaoInvalidoError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("token de trabalho invalido/inexistente e rejeitado", async () => {
  const ctx = await novoContexto();
  try {
    await assert.rejects(() => autenticarSessaoTrabalho(ctx.db, "token-de-trabalho-que-nao-existe"), TokenTrabalhoInvalidoError);
    await assert.rejects(() => autenticarSessaoTrabalho(ctx.db, undefined), TokenTrabalhoInvalidoError);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("isolamento entre estabelecimentos: cada sessao resolve somente o seu proprio estabelecimento", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const segundo = await semearSegundoEstabelecimento(ctx.db);
    const sessaoA = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const sessaoB = await semearSessaoConfiguracao(ctx.db, segundo.empresaId, segundo.estabelecimentoId);

    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessaoA.tokenBruto);
    const codigoA = enviadorEmail.mensagensEnviadas[0].corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
    const confirmadoA = await confirmarOtp(ctx.db, provedorOtpHmac, sessaoA.tokenBruto, codigoA);

    await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessaoB.tokenBruto);
    const codigoB = enviadorEmail.mensagensEnviadas[1].corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
    const confirmadoB = await confirmarOtp(ctx.db, provedorOtpHmac, sessaoB.tokenBruto, codigoB);

    assert.equal(confirmadoA.estabelecimentoId, ctx.seed.estabelecimentoId);
    assert.equal(confirmadoB.estabelecimentoId, segundo.estabelecimentoId);
    assert.notEqual(confirmadoA.tokenTrabalho, confirmadoB.tokenTrabalho);

    const autA = await autenticarSessaoTrabalho(ctx.db, confirmadoA.tokenTrabalho);
    const autB = await autenticarSessaoTrabalho(ctx.db, confirmadoB.tokenTrabalho);
    assert.equal(autA.estabelecimentoId, ctx.seed.estabelecimentoId);
    assert.equal(autB.estabelecimentoId, segundo.estabelecimentoId);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("reutilizar um token de link ja em estado terminal registra evento tentativa_reuso_token", async () => {
  const ctx = await novoContexto();
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  try {
    const sessao = await semearSessaoConfiguracao(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await ctx.db.query(`UPDATE sessoes_configuracao_fiscal SET situacao = 'concluida' WHERE id = $1`, [sessao.sessaoId]);

    await assert.rejects(
      () => solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessao.tokenBruto),
      TokenSessaoInvalidoError,
    );

    const eventos = await ctx.db.query<{ tipo_evento: string }>(
      `SELECT tipo_evento FROM eventos_sessao_configuracao_fiscal WHERE sessao_id = $1 AND tipo_evento = 'tentativa_reuso_token'`,
      [sessao.sessaoId],
    );
    assert.equal(eventos.rows.length, 1);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});
