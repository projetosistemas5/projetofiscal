import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
  semearSegundoEstabelecimento,
} from "./apoioCertificadosPg.js";
import {
  cadastrarCsc,
  listarCsc,
  revogarCsc,
  obterCscAtivoDecifrado,
  LimiteCscAtivosError,
} from "../servicos/csc.js";
import { criarProvedorKekComChaveUnica, FalhaAutenticacaoError } from "@motor-fiscal/fiscal-core";

function kekDeTeste() {
  return criarProvedorKekComChaveUnica(randomBytes(32), 1);
}

test("cadastrarCsc/obterCscAtivoDecifrado preservam o valor original e nunca em texto puro no banco", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const provedorKek = kekDeTeste();
    const resumo = await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000001",
      csc: "csc-ficticio-0123456789abcdef",
    });

    const linha = (
      await ctx.db.query<{ csc_criptografado: string }>(`SELECT csc_criptografado FROM csc_historico WHERE id = $1`, [
        resumo.id,
      ])
    ).rows[0];
    assert.ok(!linha.csc_criptografado.includes("csc-ficticio-0123456789abcdef"));

    const decifrado = await obterCscAtivoDecifrado(ctx.db, provedorKek, ctx.seed.estabelecimentoId, "homologacao");
    assert.equal(decifrado?.csc, "csc-ficticio-0123456789abcdef");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("listarCsc nunca inclui o valor do CSC", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const provedorKek = kekDeTeste();
    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000001",
      csc: "csc-ficticio-segredo",
    });

    const lista = await listarCsc(ctx.db, ctx.seed.estabelecimentoId, "homologacao");
    const serializado = JSON.stringify(lista);
    assert.ok(!serializado.includes("csc-ficticio-segredo"));
    assert.equal(lista.length, 1);
    assert.equal(lista[0].status, "ativo");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("limite de 2 CSC ativos e respeitado - o terceiro cadastro e rejeitado", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const provedorKek = kekDeTeste();
    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000001",
      csc: "csc-1",
    });
    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000002",
      csc: "csc-2",
    });

    await assert.rejects(
      cadastrarCsc(ctx.db, provedorKek, {
        estabelecimentoId: ctx.seed.estabelecimentoId,
        ambiente: "homologacao",
        identificadorCsc: "000003",
        csc: "csc-3",
      }),
      LimiteCscAtivosError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("revogar um CSC abre espaco para cadastrar outro, sem deixar o estabelecimento sem CSC valido", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const provedorKek = kekDeTeste();
    const primeiro = await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000001",
      csc: "csc-1",
    });
    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000002",
      csc: "csc-2",
    });

    const revogado = await revogarCsc(ctx.db, primeiro.id);
    assert.equal(revogado.status, "revogado");
    assert.ok(revogado.dataRevogacao);

    const terceiro = await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000003",
      csc: "csc-3",
    });
    assert.equal(terceiro.status, "ativo");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("CSC de homologacao nao e retornado ao consultar producao (e vice-versa)", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const provedorKek = kekDeTeste();
    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000001",
      csc: "csc-homologacao",
    });

    const producao = await obterCscAtivoDecifrado(ctx.db, provedorKek, ctx.seed.estabelecimentoId, "producao");
    assert.equal(producao, null);

    const listaProducao = await listarCsc(ctx.db, ctx.seed.estabelecimentoId, "producao");
    assert.equal(listaProducao.length, 0);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("AAD do CSC - copiar o csc_criptografado para a linha de OUTRO estabelecimento e rejeitado na descriptografia", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const provedorKek = kekDeTeste();
    const segundo = await semearSegundoEstabelecimento(ctx.db);

    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000001",
      csc: "csc-do-primeiro-estabelecimento",
    });
    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: segundo.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000001",
      csc: "csc-do-segundo-estabelecimento",
    });

    // Ataque simulado: copia o JSON cifrado do primeiro estabelecimento para a linha do
    // segundo - se a AAD nao vinculasse o estabelecimento, a descriptografia "funcionaria"
    // e devolveria (por engano) o CSC de outro estabelecimento.
    const cifradoDoPrimeiro = (
      await ctx.db.query<{ csc_criptografado: string }>(
        `SELECT csc_criptografado FROM csc_historico WHERE estabelecimento_id = $1 AND status = 'ativo'`,
        [ctx.seed.estabelecimentoId],
      )
    ).rows[0].csc_criptografado;
    await ctx.db.query(
      `UPDATE csc_historico SET csc_criptografado = $1 WHERE estabelecimento_id = $2 AND status = 'ativo'`,
      [cifradoDoPrimeiro, segundo.estabelecimentoId],
    );

    await assert.rejects(
      obterCscAtivoDecifrado(ctx.db, provedorKek, segundo.estabelecimentoId, "homologacao"),
      FalhaAutenticacaoError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("AAD do CSC - copiar o csc_criptografado para a linha de OUTRO ambiente (mesmo estabelecimento) e rejeitado na descriptografia", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const provedorKek = kekDeTeste();

    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      identificadorCsc: "000001",
      csc: "csc-de-homologacao",
    });
    await cadastrarCsc(ctx.db, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "producao",
      identificadorCsc: "000001",
      csc: "csc-de-producao",
    });

    const cifradoDeHomologacao = (
      await ctx.db.query<{ csc_criptografado: string }>(
        `SELECT csc_criptografado FROM csc_historico WHERE estabelecimento_id = $1 AND ambiente = 'homologacao' AND status = 'ativo'`,
        [ctx.seed.estabelecimentoId],
      )
    ).rows[0].csc_criptografado;
    await ctx.db.query(
      `UPDATE csc_historico SET csc_criptografado = $1 WHERE estabelecimento_id = $2 AND ambiente = 'producao' AND status = 'ativo'`,
      [cifradoDeHomologacao, ctx.seed.estabelecimentoId],
    );

    await assert.rejects(
      obterCscAtivoDecifrado(ctx.db, provedorKek, ctx.seed.estabelecimentoId, "producao"),
      FalhaAutenticacaoError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});
