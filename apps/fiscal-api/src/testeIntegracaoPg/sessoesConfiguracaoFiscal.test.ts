/**
 * Etapa 4.2 - sessoesConfiguracaoFiscal.ts contra PostgreSQL real (migrations 0001-0010
 * aplicadas em sequencia por montarContextoCertificadosPgReal). Os dois advisory locks
 * (idempotencia e anti-duplicacao por estabelecimento+ambiente) exigem concorrencia/
 * transacoes REAIS - pg-mem nao suporta pg_advisory_xact_lock nem bloqueio real de FOR
 * UPDATE (ver packages/database/src/simulacao/db.ts) - por isso estes testes vivem aqui,
 * nunca em apps/fiscal-api/src/test/ (mesmo criterio ja aplicado a substituirCertificado/
 * cadastrarCsc).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { criarProvedorKekComChaveUnica } from "@motor-fiscal/fiscal-core";
import type { PgLike } from "@motor-fiscal/database";
import {
  criarSessaoConfiguracao,
  consultarSessaoConfiguracao,
  cancelarSessaoConfiguracao,
  ChaveIdempotenciaInvalidaError,
  IdempotenciaConteudoDivergenteError,
  ConfiguracaoFiscalAusenteError,
  SessaoConfiguracaoJaExistenteError,
  SessaoConfiguracaoNaoEncontradaError,
  SessaoConfiguracaoNaoCancelavelError,
} from "../servicos/sessoesConfiguracaoFiscal.js";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
  semearSegundoEstabelecimento,
  type ContextoCertificadosPgReal,
} from "./apoioCertificadosPg.js";

const PORTAL_BASE_URL = "https://portal.exemplo.com";

function kek() {
  return criarProvedorKekComChaveUnica(randomBytes(32), 1);
}

async function semearSistemaComercial(db: PgLike, empresaId: string, estabelecimentoId: string): Promise<string> {
  const sistemaComercialId = randomUUID();
  await db.query(
    `INSERT INTO sistemas_comerciais (id, nome, empresa_id, situacao, permissoes)
     VALUES ($1, 'Sistema Comercial de Teste', $2, 'ativo',
             ARRAY['solicitar_configuracao_fiscal','consultar_configuracoes_fiscais','gerenciar_sessao_configuracao_fiscal']::text[])`,
    [sistemaComercialId, empresaId],
  );
  await db.query(
    `INSERT INTO autorizacoes_estabelecimento (sistema_comercial_id, estabelecimento_id, situacao)
     VALUES ($1, $2, 'autorizado')`,
    [sistemaComercialId, estabelecimentoId],
  );
  return sistemaComercialId;
}

async function montar(): Promise<ContextoCertificadosPgReal & { sistemaComercialId: string }> {
  const ctx = await montarContextoCertificadosPgReal();
  const sistemaComercialId = await semearSistemaComercial(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
  return { ...ctx, sistemaComercialId };
}

test("cria uma sessao nova: devolve link uma unica vez, situacao pendente, repeticao=false", async () => {
  const ctx = await montar();
  try {
    const resultado = await criarSessaoConfiguracao(ctx.db, kek(), PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-001",
    });
    assert.equal(resultado.situacao, "pendente");
    assert.equal(resultado.repeticao, false);
    assert.ok(resultado.link.startsWith(`${PORTAL_BASE_URL}/configuracao-fiscal/`));

    const linha = await ctx.db.query<{ ambiente: string; token_hash: string }>(
      `SELECT ambiente, token_hash FROM sessoes_configuracao_fiscal WHERE id = $1`,
      [resultado.sessaoId],
    );
    assert.equal(linha.rows[0].ambiente, "homologacao", "ambiente sempre resolvido da config fiscal, nunca aceito do chamador");
    assert.ok(!resultado.link.includes(linha.rows[0].token_hash), "o link nunca contem o HASH do token");

    const eventos = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM eventos_sessao_configuracao_fiscal WHERE sessao_id = $1 AND tipo_evento = 'criada'`,
      [resultado.sessaoId],
    );
    assert.equal(eventos.rows[0].total, "1");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("Idempotencia - repetir a MESMA chave com o MESMO conteudo devolve a resposta original, com o MESMO link, sem criar segunda sessao", async () => {
  const ctx = await montar();
  try {
    const provedorKek = kek();
    const primeira = await criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-repeticao",
    });
    const segunda = await criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-repeticao",
    });
    assert.equal(segunda.repeticao, true);
    assert.equal(segunda.sessaoId, primeira.sessaoId);
    assert.equal(segunda.link, primeira.link, "a repeticao devolve o MESMO link originalmente gerado");

    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM sessoes_configuracao_fiscal WHERE estabelecimento_id = $1`,
      [ctx.seed.estabelecimentoId],
    );
    assert.equal(total.rows[0].total, "1", "nenhuma segunda sessao foi criada pela repeticao");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("Idempotencia - mesma chave usada para um estabelecimento DIFERENTE (conteudo divergente) e rejeitada, sem reaproveitar a resposta", async () => {
  const ctx = await montar();
  try {
    const provedorKek = kek();
    await criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-conteudo-divergente",
    });

    const segundoEstabelecimento = await semearSegundoEstabelecimento(ctx.db);
    await ctx.db.query(
      `INSERT INTO autorizacoes_estabelecimento (sistema_comercial_id, estabelecimento_id, situacao)
       VALUES ($1, $2, 'autorizado')`,
      [ctx.sistemaComercialId, segundoEstabelecimento.estabelecimentoId],
    );

    await assert.rejects(
      criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
        estabelecimentoId: segundoEstabelecimento.estabelecimentoId,
        sistemaComercialId: ctx.sistemaComercialId,
        chaveIdempotencia: "chave-conteudo-divergente",
      }),
      IdempotenciaConteudoDivergenteError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("Idempotencia - a MESMA chave literal usada por DOIS sistemas comerciais diferentes nunca colide (escopo por sistema_comercial_id)", async () => {
  const ctx = await montar();
  try {
    const outroSistemaComercialId = await semearSistemaComercial(ctx.db, ctx.seed.empresaId, ctx.seed.estabelecimentoId);
    const provedorKek = kek();

    const r1 = await criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-compartilhada",
    });
    // O primeiro sistema ja criou a sessao viva - o segundo, com chave DIFERENTE (no escopo
    // dele, pois chave_idempotencia e escopada por sistema_comercial_id) mas MESMO
    // estabelecimento+ambiente, deve cair no bloqueio de "sessao ja existente" (lock 2), nao
    // no de idempotencia (lock 1) - prova de que os dois sistemas nunca compartilham a chave.
    await assert.rejects(
      criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
        estabelecimentoId: ctx.seed.estabelecimentoId,
        sistemaComercialId: outroSistemaComercialId,
        chaveIdempotencia: "chave-compartilhada",
      }),
      SessaoConfiguracaoJaExistenteError,
    );
    assert.ok(r1.sessaoId);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("Idempotencia - chave ausente/vazia/mal formada e rejeitada ANTES de abrir qualquer transacao", async () => {
  const ctx = await montar();
  try {
    for (const chaveInvalida of [undefined, null, "", "x".repeat(256), "chave com espaco", "chave/barra"]) {
      await assert.rejects(
        criarSessaoConfiguracao(ctx.db, kek(), PORTAL_BASE_URL, {
          estabelecimentoId: ctx.seed.estabelecimentoId,
          sistemaComercialId: ctx.sistemaComercialId,
          chaveIdempotencia: chaveInvalida,
        }),
        ChaveIdempotenciaInvalidaError,
      );
    }
    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM sessoes_configuracao_fiscal WHERE estabelecimento_id = $1`,
      [ctx.seed.estabelecimentoId],
    );
    assert.equal(total.rows[0].total, "0", "nenhuma chave invalida chegou a criar sessao");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("Idempotencia - chave reutilizada APOS expirar a retencao de 24h e tratada como uma solicitacao nova (nao repeticao)", async () => {
  const ctx = await montar();
  try {
    const provedorKek = kek();
    const primeira = await criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-expirada",
    });
    // Forca a expiracao do registro de idempotencia (sem esperar 24h de verdade) e cancela a
    // sessao viva, para que a "nova" tentativa nao esbarre no bloqueio de sessao-ja-existente.
    // now() no momento do UPDATE e sempre > criado_em (gravado alguns milissegundos antes) -
    // satisfaz a CHECK de expiracao - e ja esta no passado para a proxima consulta que compara
    // contra um now() mais recente ainda.
    await ctx.db.query(
      `UPDATE idempotencia_sessoes_configuracao_fiscal SET expira_em = now()
        WHERE sistema_comercial_id = $1 AND chave_idempotencia = $2`,
      [ctx.sistemaComercialId, "chave-expirada"],
    );
    await cancelarSessaoConfiguracao(ctx.db, ctx.seed.estabelecimentoId, primeira.sessaoId);

    const segunda = await criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-expirada",
    });
    assert.equal(segunda.repeticao, false, "apos expirar, a mesma chave cria uma sessao NOVA, nao uma repeticao");
    assert.notEqual(segunda.sessaoId, primeira.sessaoId);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("Configuracao fiscal ausente lanca ConfiguracaoFiscalAusenteError, nunca cria sessao", async () => {
  const ctx = await montar();
  try {
    await ctx.db.query(`DELETE FROM configuracoes_fiscais WHERE estabelecimento_id = $1`, [
      ctx.seed.estabelecimentoId,
    ]);
    await assert.rejects(
      criarSessaoConfiguracao(ctx.db, kek(), PORTAL_BASE_URL, {
        estabelecimentoId: ctx.seed.estabelecimentoId,
        sistemaComercialId: ctx.sistemaComercialId,
        chaveIdempotencia: "chave-sem-config",
      }),
      ConfiguracaoFiscalAusenteError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

for (const quantidade of [2, 10, 50]) {
  test(`Concorrencia - ${quantidade} requisicoes simultaneas com a MESMA chave: exatamente 1 sessao criada, todas recebem o mesmo link`, async () => {
    const ctx = await montar();
    try {
      const provedorKek = kek();
      const resultados = await Promise.all(
        Array.from({ length: quantidade }, () =>
          criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
            estabelecimentoId: ctx.seed.estabelecimentoId,
            sistemaComercialId: ctx.sistemaComercialId,
            chaveIdempotencia: `chave-concorrente-${quantidade}`,
          }),
        ),
      );
      const links = new Set(resultados.map((r) => r.link));
      const sessaoIds = new Set(resultados.map((r) => r.sessaoId));
      assert.equal(links.size, 1, "todas as chamadas concorrentes devem devolver o MESMO link");
      assert.equal(sessaoIds.size, 1);
      assert.equal(
        resultados.filter((r) => !r.repeticao).length,
        1,
        "exatamente uma chamada deve ser a criadora (repeticao=false)",
      );

      const total = await ctx.db.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM sessoes_configuracao_fiscal WHERE estabelecimento_id = $1`,
        [ctx.seed.estabelecimentoId],
      );
      assert.equal(total.rows[0].total, "1");
    } finally {
      await encerrarContextoCertificadosPgReal(ctx);
    }
  });
}

test("Concorrencia - duas requisicoes simultaneas com chaves DIFERENTES para o MESMO estabelecimento: so uma cria, a outra recebe SessaoConfiguracaoJaExistenteError", async () => {
  const ctx = await montar();
  try {
    const provedorKek = kek();
    const resultados = await Promise.allSettled([
      criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
        estabelecimentoId: ctx.seed.estabelecimentoId,
        sistemaComercialId: ctx.sistemaComercialId,
        chaveIdempotencia: "chave-x",
      }),
      criarSessaoConfiguracao(ctx.db, provedorKek, PORTAL_BASE_URL, {
        estabelecimentoId: ctx.seed.estabelecimentoId,
        sistemaComercialId: ctx.sistemaComercialId,
        chaveIdempotencia: "chave-y",
      }),
    ]);
    const cumpridas = resultados.filter((r) => r.status === "fulfilled");
    const rejeitadas = resultados.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    assert.equal(cumpridas.length, 1);
    assert.equal(rejeitadas.length, 1);
    assert.ok(rejeitadas[0].reason instanceof SessaoConfiguracaoJaExistenteError);

    const total = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM sessoes_configuracao_fiscal WHERE estabelecimento_id = $1`,
      [ctx.seed.estabelecimentoId],
    );
    assert.equal(total.rows[0].total, "1");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("consultarSessaoConfiguracao - isolamento entre estabelecimentos: sessao de A nunca e encontrada ao consultar por B", async () => {
  const ctx = await montar();
  try {
    const resultado = await criarSessaoConfiguracao(ctx.db, kek(), PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-isolamento",
    });
    const outroEstabelecimento = await semearSegundoEstabelecimento(ctx.db);

    const viaProprioEstabelecimento = await consultarSessaoConfiguracao(
      ctx.db,
      ctx.seed.estabelecimentoId,
      resultado.sessaoId,
    );
    assert.ok(viaProprioEstabelecimento);

    const viaOutroEstabelecimento = await consultarSessaoConfiguracao(
      ctx.db,
      outroEstabelecimento.estabelecimentoId,
      resultado.sessaoId,
    );
    assert.equal(viaOutroEstabelecimento, null, "nunca revela uma sessao de outro estabelecimento");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("cancelarSessaoConfiguracao - cancela uma sessao pendente, registra o evento, e nunca permite cancelar de novo", async () => {
  const ctx = await montar();
  try {
    const resultado = await criarSessaoConfiguracao(ctx.db, kek(), PORTAL_BASE_URL, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      sistemaComercialId: ctx.sistemaComercialId,
      chaveIdempotencia: "chave-cancelamento",
    });
    const cancelada = await cancelarSessaoConfiguracao(ctx.db, ctx.seed.estabelecimentoId, resultado.sessaoId);
    assert.equal(cancelada.situacao, "cancelada");
    assert.ok(cancelada.canceladaEm);

    await assert.rejects(
      cancelarSessaoConfiguracao(ctx.db, ctx.seed.estabelecimentoId, resultado.sessaoId),
      SessaoConfiguracaoNaoCancelavelError,
    );

    const eventos = await ctx.db.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM eventos_sessao_configuracao_fiscal WHERE sessao_id = $1 AND tipo_evento = 'cancelada'`,
      [resultado.sessaoId],
    );
    assert.equal(eventos.rows[0].total, "1");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("cancelarSessaoConfiguracao - sessao inexistente (ou de outro estabelecimento) lanca SessaoConfiguracaoNaoEncontradaError", async () => {
  const ctx = await montar();
  try {
    await assert.rejects(
      cancelarSessaoConfiguracao(ctx.db, ctx.seed.estabelecimentoId, randomUUID()),
      SessaoConfiguracaoNaoEncontradaError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});
