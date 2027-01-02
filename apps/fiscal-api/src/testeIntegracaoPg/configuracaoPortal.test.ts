/**
 * Testes de servico (sem HTTP) do envelope restrito de configuracao fiscal do Portal
 * (Etapa 4.3.2, configuracaoPortal.ts) - contra PostgreSQL real (migrations 0001-0011).
 *
 * A falha de armazenamento + compensacao (upload ok / persistencia falha / orfao) ja e coberta
 * a fundo por certificados.test.ts (substituirCertificado, reaproveitado aqui sem alteracao) -
 * nao duplicada neste arquivo. O mapeamento HTTP de uma falha de Storage para 500 sem vazar
 * detalhe interno fica em rotasPortal.test.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { criarProvedorKekComChaveUnica } from "@motor-fiscal/fiscal-core";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
  semearSegundoEstabelecimento,
  CNPJ_ESTABELECIMENTO_TESTE,
  type ContextoCertificadosPgReal,
} from "./apoioCertificadosPg.js";
import { semearSessaoConfiguracao } from "./apoioPortal.js";
import { criarProvedorOtpHmacComSegredoUnico } from "../seguranca/otpHmac.js";
import { criarEnviadorDeEmailSimulado } from "../servicos/emailPortal.js";
import { ArmazenamentoCertificadosMemoria } from "../servicos/armazenamentoCertificados.js";
import {
  solicitarOtp,
  confirmarOtp,
  autenticarSessaoTrabalho,
  TokenTrabalhoInvalidoError,
  type SessaoTrabalhoAutenticada,
} from "../servicos/autenticacaoPortal.js";
import { gerarPfxFicticio, SENHA_PFX_FICTICIO } from "../testSupport/pfxFicticio.js";
import { CscNaoEncontradoError, LimiteCscAtivosError } from "../servicos/csc.js";
import {
  consultarConfiguracaoPortal,
  enviarCertificadoPortal,
  cadastrarCscPortal,
  revogarCscPortal,
  concluirConfiguracaoPortal,
  SessaoNaoEmAndamentoError,
  CertificadoEntradaInvalidaError,
  CscEntradaInvalidaError,
  PendenciasNaoResolvidasError,
  LIMITE_PFX_BRUTO_BYTES,
} from "../servicos/configuracaoPortal.js";
import { CnpjCertificadoIncompativelError } from "@motor-fiscal/fiscal-core";

async function novoContexto(): Promise<ContextoCertificadosPgReal> {
  return montarContextoCertificadosPgReal();
}

function novoProvedorEEmail() {
  return { provedorOtpHmac: criarProvedorOtpHmacComSegredoUnico(randomBytes(32), 1), enviadorEmail: criarEnviadorDeEmailSimulado() };
}

function novoProvedorKek() {
  return criarProvedorKekComChaveUnica(randomBytes(32), 1);
}

function extrairCodigo(corpo: string): string {
  const codigo = corpo.match(/codigo de verificacao e: (\d{6})/)?.[1];
  assert.ok(codigo, "o corpo simulado deveria conter o codigo de 6 digitos");
  return codigo!;
}

/** Roda o fluxo completo (sem HTTP) ate obter uma SessaoTrabalhoAutenticada real e valida. */
async function autenticarSessao(
  ctx: ContextoCertificadosPgReal,
  empresaId: string,
  estabelecimentoId: string,
): Promise<{ sessao: SessaoTrabalhoAutenticada; tokenTrabalhoBruto: string }> {
  const { provedorOtpHmac, enviadorEmail } = novoProvedorEEmail();
  const sessaoSemeada = await semearSessaoConfiguracao(ctx.db, empresaId, estabelecimentoId);
  await solicitarOtp(ctx.db, provedorOtpHmac, enviadorEmail, sessaoSemeada.tokenBruto);
  const codigo = extrairCodigo(enviadorEmail.mensagensEnviadas[0].corpo);
  const confirmado = await confirmarOtp(ctx.db, provedorOtpHmac, sessaoSemeada.tokenBruto, codigo);
  const sessao = await autenticarSessaoTrabalho(ctx.db, confirmado.tokenTrabalho);
  return { sessao, tokenTrabalhoBruto: confirmado.tokenTrabalho };
}

test("exigirSessaoEmAndamento: certificado/CSC/conclusao rejeitam uma sessao que nao esta 'em_andamento'", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    // Objeto construido diretamente (nao autenticado de verdade) so para exercitar a guarda -
    // na pratica um token de trabalho emitido so existe com situacao='em_andamento' (ver
    // confirmarOtp), entao este e um cenario de defesa em profundidade, nao um fluxo real.
    const sessaoPendente: SessaoTrabalhoAutenticada = {
      sessaoId: randomUUID(),
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      situacao: "pendente",
      expiraEm: new Date(Date.now() + 60_000).toISOString(),
    };

    await assert.rejects(
      () => enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessaoPendente, { pfxBase64: "x", senha: "y" }),
      SessaoNaoEmAndamentoError,
    );
    await assert.rejects(
      () => cadastrarCscPortal(ctx.db, provedorKek, sessaoPendente, { identificadorCsc: "1", csc: "abc" }),
      SessaoNaoEmAndamentoError,
    );
    await assert.rejects(() => revogarCscPortal(ctx.db, sessaoPendente, randomUUID()), SessaoNaoEmAndamentoError);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("GET configuracao: pendencias iniciais sao certificado_ausente e csc_ausente (numeracao ja satisfeita pelo seed)", async () => {
  const ctx = await novoContexto();
  try {
    const { sessao } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const situacao = await consultarConfiguracaoPortal(ctx.db, sessao);
    assert.equal(situacao.ambiente, "homologacao");
    assert.equal(situacao.prontoParaEmissao, false);
    assert.deepEqual([...situacao.pendencias].sort(), ["certificado_ausente", "csc_ausente"]);
    assert.deepEqual(situacao.cscAtivos, []);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("GET configuracao: cscAtivos traz exatamente id/identificadorCsc/status/dataAtivacao, nunca o valor do CSC, nunca revogados, isolado por estabelecimento+ambiente", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const { sessao } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);

    const valorSecreto1 = randomUUID();
    const valorSecreto2 = randomUUID();
    const c1 = await cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "1", csc: valorSecreto1 });
    await cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "2", csc: valorSecreto2 });
    await revogarCscPortal(ctx.db, sessao, c1.id);

    // Segundo estabelecimento, com um CSC proprio - nunca deve aparecer na lista do primeiro.
    const segundo = await semearSegundoEstabelecimento(ctx.db);
    const { sessao: sessaoSegundo } = await autenticarSessao(ctx, segundo.empresaId, segundo.estabelecimentoId);
    await cadastrarCscPortal(ctx.db, provedorKek, sessaoSegundo, { identificadorCsc: "1", csc: randomUUID() });

    const situacao = await consultarConfiguracaoPortal(ctx.db, sessao);
    assert.equal(situacao.cscAtivos.length, 1, "o CSC revogado nao deveria aparecer, nem o do segundo estabelecimento");
    const [unico] = situacao.cscAtivos;
    assert.deepEqual(Object.keys(unico).sort(), ["dataAtivacao", "identificadorCsc", "id", "status"].sort());
    assert.equal(unico.identificadorCsc, "2");
    assert.equal(unico.status, "ativo");
    // node-postgres devolve timestamptz como Date em tempo de execucao (apesar do tipo TS
    // declarar string - mesma caracteristica ja presente em CscResumo/CertificadoResumo,
    // nao introduzida aqui) - so garante presenca, nunca a forma exata do valor.
    assert.ok(unico.dataAtivacao);

    const serializado = JSON.stringify(situacao);
    assert.ok(!serializado.includes(valorSecreto1) && !serializado.includes(valorSecreto2), "o valor do CSC nunca deve aparecer na resposta");

    // Isolamento por AMBIENTE (mesmo estabelecimento): nada cadastrado em producao.
    const situacaoProducao = await consultarConfiguracaoPortal(ctx.db, {
      ...sessao,
      ambiente: "producao",
    });
    assert.deepEqual(situacaoProducao.cscAtivos, []);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("certificado: cadastro valido usa o CNPJ do BANCO (nunca do corpo) e registra 'etapa_concluida'", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const { sessao } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const pfx = gerarPfxFicticio({ cnpj: CNPJ_ESTABELECIMENTO_TESTE });

    const resumo = await enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, {
      pfxBase64: pfx.toString("base64"),
      senha: SENHA_PFX_FICTICIO,
    });
    assert.equal(resumo.estabelecimentoId, ctx.seed.estabelecimentoId);
    assert.equal(resumo.ambiente, "homologacao");
    assert.equal(resumo.situacao, "ativo");

    const eventos = await ctx.db.query<{ tipo_evento: string; detalhe: { etapa: string } }>(
      `SELECT tipo_evento, detalhe FROM eventos_sessao_configuracao_fiscal WHERE sessao_id = $1 AND tipo_evento = 'etapa_concluida'`,
      [sessao.sessaoId],
    );
    assert.equal(eventos.rows.length, 1);
    assert.equal(eventos.rows[0].detalhe.etapa, "certificado");

    // Nunca vaza PFX/senha/DEK no resumo devolvido.
    const serializado = JSON.stringify(resumo);
    assert.ok(!serializado.includes(SENHA_PFX_FICTICIO));
    assert.ok(!serializado.includes(pfx.toString("base64")));
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("certificado: CNPJ do certificado incompativel com o estabelecimento (do banco) e rejeitado", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const { sessao } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const pfxDeOutroCnpj = gerarPfxFicticio({ cnpj: "99999999000199" });

    await assert.rejects(
      () =>
        enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, {
          pfxBase64: pfxDeOutroCnpj.toString("base64"),
          senha: SENHA_PFX_FICTICIO,
        }),
      CnpjCertificadoIncompativelError,
    );
    assert.equal(armazenamento.listarCaminhos().length, 0, "nada deveria ter sido enviado ao Storage");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("certificado: base64 invalido, vazio, PFX grande demais e senha vazia sao rejeitados ANTES de tocar o Storage", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const { sessao } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);

    await assert.rejects(
      () => enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, { pfxBase64: "isto nao e base64!!", senha: "x" }),
      CertificadoEntradaInvalidaError,
    );
    await assert.rejects(
      () => enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, { pfxBase64: "", senha: "x" }),
      CertificadoEntradaInvalidaError,
    );
    await assert.rejects(
      () => enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, { pfxBase64: "AAAA", senha: "" }),
      CertificadoEntradaInvalidaError,
    );

    const pfxGigante = Buffer.alloc(LIMITE_PFX_BRUTO_BYTES + 1, 1);
    await assert.rejects(
      () =>
        enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, {
          pfxBase64: pfxGigante.toString("base64"),
          senha: SENHA_PFX_FICTICIO,
        }),
      CertificadoEntradaInvalidaError,
    );

    assert.equal(armazenamento.listarCaminhos().length, 0, "nenhum upload deveria ter acontecido");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("CSC: cadastro valido, limite de 2 ativos, identificador/valor invalidos", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const { sessao } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);

    const c1 = await cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "1", csc: randomUUID() });
    assert.equal(c1.estabelecimentoId, ctx.seed.estabelecimentoId);
    assert.equal(c1.ambiente, "homologacao");
    await cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "2", csc: randomUUID() });

    await assert.rejects(
      () => cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "3", csc: randomUUID() }),
      LimiteCscAtivosError,
    );

    await assert.rejects(
      () => cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "", csc: randomUUID() }),
      CscEntradaInvalidaError,
    );
    await assert.rejects(
      () => cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "4", csc: "" }),
      CscEntradaInvalidaError,
    );

    const serializado = JSON.stringify(c1);
    assert.ok(!serializado.match(/csc["']?\s*:\s*"[0-9a-f-]{36}"/i), "o valor do CSC nunca deve aparecer no resumo");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("CSC: revogacao e isolada por estabelecimento - sessao de OUTRO estabelecimento nunca revoga (404 identico a id inexistente)", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const { sessao: sessaoA } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const segundo = await semearSegundoEstabelecimento(ctx.db);
    const { sessao: sessaoB } = await autenticarSessao(ctx, segundo.empresaId, segundo.estabelecimentoId);

    const cscDeA = await cadastrarCscPortal(ctx.db, provedorKek, sessaoA, { identificadorCsc: "1", csc: randomUUID() });

    await assert.rejects(() => revogarCscPortal(ctx.db, sessaoB, cscDeA.id), CscNaoEncontradoError);
    await assert.rejects(() => revogarCscPortal(ctx.db, sessaoA, randomUUID()), CscNaoEncontradoError);

    const revogado = await revogarCscPortal(ctx.db, sessaoA, cscDeA.id);
    assert.equal(revogado.status, "revogado");
    await assert.rejects(() => revogarCscPortal(ctx.db, sessaoA, cscDeA.id), CscNaoEncontradoError, "revogar de novo (ja revogado) tambem falha");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("conclusao: rejeitada com pendencias restantes, aceita quando tudo preenchido, e marca a sessao 'concluida'", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const { sessao, tokenTrabalhoBruto } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);

    await assert.rejects(async () => {
      try {
        await concluirConfiguracaoPortal(ctx.db, sessao);
      } catch (e) {
        assert.ok(e instanceof PendenciasNaoResolvidasError);
        assert.deepEqual([...e.pendencias].sort(), ["certificado_ausente", "csc_ausente"]);
        throw e;
      }
    }, PendenciasNaoResolvidasError);

    await enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, {
      pfxBase64: gerarPfxFicticio({ cnpj: CNPJ_ESTABELECIMENTO_TESTE }).toString("base64"),
      senha: SENHA_PFX_FICTICIO,
    });
    await cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "1", csc: randomUUID() });

    const resultado = await concluirConfiguracaoPortal(ctx.db, sessao);
    assert.equal(resultado.prontoParaEmissao, true);

    const linha = await ctx.db.query<{ situacao: string; concluida_em: string | null }>(
      `SELECT situacao, concluida_em FROM sessoes_configuracao_fiscal WHERE id = $1`,
      [sessao.sessaoId],
    );
    assert.equal(linha.rows[0].situacao, "concluida");
    assert.ok(linha.rows[0].concluida_em !== null);

    const evento = await ctx.db.query(
      `SELECT 1 FROM eventos_sessao_configuracao_fiscal WHERE sessao_id = $1 AND tipo_evento = 'concluida'`,
      [sessao.sessaoId],
    );
    assert.equal(evento.rows.length, 1);

    // O token de trabalho, agora que a sessao esta 'concluida', deixa de autenticar (situacao
    // nao esta mais em SITUACOES_AUTENTICAVEIS) - nunca uma decisao do Portal, estrutural.
    await assert.rejects(() => autenticarSessaoTrabalho(ctx.db, tokenTrabalhoBruto), TokenTrabalhoInvalidoError);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("conclusao: a conclusao NUNCA altera o ambiente da configuracao fiscal nem autoriza producao", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const { sessao } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, {
      pfxBase64: gerarPfxFicticio({ cnpj: CNPJ_ESTABELECIMENTO_TESTE }).toString("base64"),
      senha: SENHA_PFX_FICTICIO,
    });
    await cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "1", csc: randomUUID() });

    const antes = await ctx.db.query<{ ambiente_ativo: string }>(
      `SELECT ambiente_ativo FROM configuracoes_fiscais WHERE estabelecimento_id = $1`,
      [ctx.seed.estabelecimentoId],
    );
    await concluirConfiguracaoPortal(ctx.db, sessao);
    const depois = await ctx.db.query<{ ambiente_ativo: string }>(
      `SELECT ambiente_ativo FROM configuracoes_fiscais WHERE estabelecimento_id = $1`,
      [ctx.seed.estabelecimentoId],
    );
    assert.equal(depois.rows[0].ambiente_ativo, antes.rows[0].ambiente_ativo);
    assert.equal(depois.rows[0].ambiente_ativo, "homologacao");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("conclusao: concorrencia - duas chamadas simultaneas concluem a sessao exatamente uma vez", async () => {
  const ctx = await novoContexto();
  try {
    const provedorKek = novoProvedorKek();
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const { sessao } = await autenticarSessao(ctx, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    await enviarCertificadoPortal(ctx.db, armazenamento, provedorKek, sessao, {
      pfxBase64: gerarPfxFicticio({ cnpj: CNPJ_ESTABELECIMENTO_TESTE }).toString("base64"),
      senha: SENHA_PFX_FICTICIO,
    });
    await cadastrarCscPortal(ctx.db, provedorKek, sessao, { identificadorCsc: "1", csc: randomUUID() });

    const resultados = await Promise.allSettled([
      concluirConfiguracaoPortal(ctx.db, sessao),
      concluirConfiguracaoPortal(ctx.db, sessao),
    ]);
    const sucesso = resultados.filter((r) => r.status === "fulfilled");
    const falha = resultados.filter((r) => r.status === "rejected");
    assert.equal(sucesso.length, 1);
    assert.equal(falha.length, 1);
    assert.ok((falha[0] as PromiseRejectedResult).reason instanceof SessaoNaoEmAndamentoError);

    const eventos = await ctx.db.query(
      `SELECT 1 FROM eventos_sessao_configuracao_fiscal WHERE sessao_id = $1 AND tipo_evento = 'concluida'`,
      [sessao.sessaoId],
    );
    assert.equal(eventos.rows.length, 1, "o evento de conclusao nunca deveria ser gravado duas vezes");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});
