/**
 * Etapa 5.11 - correcao dos achados criticos 1 e 2 de
 * RELATORIO_AUDITORIA_ETAPA_5_10.md (exclusividade real na recuperacao de
 * solicitacoes orfas). Cenarios A-L do pedido da etapa, todos contra
 * PostgreSQL REAL (unico lugar onde corridas de verdade existem - pg-mem e
 * single-threaded).
 *
 * Etapa 5.12 - ajustes pos-auditoria (RELATORIO_ETAPA_5_12.md): cenarios C e
 * F passaram a verificar explicitamente o consumo/desperdicio de numeracao
 * (antes implicito); novo cenario M cobre a interrupcao entre a reserva de
 * numero e o INSERT do documento; titulos de B e D corrigidos para nao
 * sugerir concorrencia real onde ha manipulacao sequencial de estado.
 *
 * Nenhum teste aqui depende de sleep/temporizacao aleatoria para forcar uma
 * interleaving especifica: a serializacao vem ou de locks reais do Postgres
 * (SELECT ... FOR UPDATE, via Promise.all sobre chamadas genuinamente
 * concorrentes), ou de um "portao" determinístico (uma Promise liberada
 * manualmente pelo proprio teste, nunca por tempo) injetado atraves do
 * callback `confirmarPosse` que criarEAutorizarDocumento ja aceita.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { PgLike } from "@motor-fiscal/database";
import type { FiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { criarEAutorizarDocumento, calcularPayloadHash } from "../servicos/emissao.js";
import { obterProximoNumeroAtomico } from "../servicos/numeracao.js";
import {
  recuperarUmaSolicitacaoOrfa,
  MAX_TENTATIVAS_RECUPERACAO,
} from "../servicos/recuperacaoOrfas.js";
import { SolicitacaoEmissaoSchema, ReivindicacaoPerdidaError } from "../servicos/tiposApi.js";
import { montarSolicitacao } from "../testSupport/apoio.js";
import { montarContextoPgReal, encerrarContextoPgReal, type ContextoPgReal } from "./apoioPg.js";

async function inserirSolicitacaoOrfa(ctx: ContextoPgReal, chave: string, criadaHaMs = 60_000) {
  const input = montarSolicitacao(ctx, { identificadorIdempotencia: chave });
  const payloadHash = calcularPayloadHash(SolicitacaoEmissaoSchema.parse(input));
  const r = await ctx.db.query<{ id: string }>(
    `INSERT INTO solicitacoes_emissao
       (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload, criado_em)
     VALUES ($1, $2, $3, $4, $5::jsonb, now() - ($6 || ' milliseconds')::interval)
     RETURNING id`,
    [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, chave, payloadHash, JSON.stringify(input), String(criadaHaMs)],
  );
  return { id: r.rows[0].id as string, input: SolicitacaoEmissaoSchema.parse(input) };
}

/**
 * Reproduz, fora de recuperacaoOrfas.ts, exatamente a MESMA transacao de
 * reivindicacao (SELECT ... FOR UPDATE + UPDATE incrementando
 * tentativas_recuperacao/recuperacao_epoca) - usado so para preparar cenarios
 * de teste que precisam controlar manualmente o "worker 1" (ex.: simular que
 * ele ja reivindicou e esta demorando). Nunca reimplementa a logica de
 * NEGOCIO (criarEAutorizarDocumento) - so o protocolo de reivindicacao, que
 * e puramente SQL.
 */
async function reivindicarManualmente(db: PgLike, solicitacaoId: string): Promise<number> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(`SELECT 1 FROM solicitacoes_emissao WHERE id = $1 FOR UPDATE`, [solicitacaoId]);
    const r = await client.query<{ recuperacao_epoca: number }>(
      `UPDATE solicitacoes_emissao
       SET tentativas_recuperacao = tentativas_recuperacao + 1,
           recuperacao_reivindicada_em = now(),
           recuperacao_epoca = recuperacao_epoca + 1
       WHERE id = $1
       RETURNING recuperacao_epoca`,
      [solicitacaoId],
    );
    await client.query("COMMIT");
    return r.rows[0].recuperacao_epoca;
  } catch (erro) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

function confirmarPosseDireta(db: PgLike, solicitacaoId: string, minhaEpoca: number) {
  return async () => {
    const r = await db.query<{ recuperacao_epoca: number }>(
      `SELECT recuperacao_epoca FROM solicitacoes_emissao WHERE id = $1`,
      [solicitacaoId],
    );
    if (r.rows[0]?.recuperacao_epoca !== minhaEpoca) {
      throw new ReivindicacaoPerdidaError(solicitacaoId);
    }
  };
}

/** Portao deterministico: nunca libera por tempo, so quando o proprio teste chamar liberar(). */
function criarPortao() {
  let liberar!: () => void;
  const promessa = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  return { aguardar: () => promessa, liberar: () => liberar() };
}

function criarProviderEspiao(base: FiscalAuthorizationProvider) {
  let chamadasAutorizar = 0;
  const espiao: FiscalAuthorizationProvider = {
    autorizar: async (input) => {
      chamadasAutorizar += 1;
      return base.autorizar(input);
    },
    consultarSituacao: (input) => base.consultarSituacao(input),
    cancelar: (input) => base.cancelar(input),
  };
  return { espiao, contarChamadasAutorizar: () => chamadasAutorizar };
}

async function contarDocumentos(db: PgLike, solicitacaoId: string): Promise<number> {
  const r = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM documentos_fiscais WHERE solicitacao_id = $1`,
    [solicitacaoId],
  );
  return Number(r.rows[0].total);
}

async function ultimoNumero(ctx: ContextoPgReal): Promise<number> {
  const r = await ctx.db.query<{ ultimo_numero: string }>(
    `SELECT ultimo_numero FROM numeracao_controle WHERE serie_id = $1 AND ambiente = 'simulacao'`,
    [ctx.seed.serieId],
  );
  return Number(r.rows[0]?.ultimo_numero ?? 0);
}

test("A - dois workers reivindicam a MESMA orfa simultaneamente: exatamente um cria o documento, o provider e chamado uma unica vez", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { espiao, contarChamadasAutorizar } = criarProviderEspiao(ctx.provider);
    const { id } = await inserirSolicitacaoOrfa(ctx, "fencing-a-1");

    const [r1, r2] = await Promise.all([
      recuperarUmaSolicitacaoOrfa(ctx.db, espiao),
      recuperarUmaSolicitacaoOrfa(ctx.db, espiao),
    ]);
    const resultados = [r1, r2];
    const retomadas = resultados.filter((r) => r.resultado === "retomada");
    const nenhuma = resultados.filter((r) => r.resultado === "nenhuma_orfa_elegivel");
    assert.equal(retomadas.length, 1, "exatamente um worker deve retomar");
    assert.equal(nenhuma.length, 1, "o outro worker nao deve encontrar nenhuma orfa elegivel");
    assert.equal(await contarDocumentos(ctx.db, id), 1, "nunca mais de um documento (M3)");
    assert.equal(contarChamadasAutorizar(), 1, "o provider deve ser chamado exatamente uma vez, nunca duas");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("B - (simulacao de estado via chamada direta, NAO concorrencia real: nenhum segundo worker jamais aparece neste teste) cooldown parece expirado por timestamp, mas a epoca nunca diverge: conclui normalmente, sem ReivindicacaoPerdidaError", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { id, input } = await inserirSolicitacaoOrfa(ctx, "fencing-b-1");
    const minhaEpoca = await reivindicarManualmente(ctx.db, id);
    // Mesmo que o cooldown ja tenha "vencido" na pratica (ninguem o verifica
    // de novo aqui - o cooldown so e avaliado pela proxima SELECT...FOR UPDATE
    // de uma nova reivindicacao, que nunca acontece neste teste), a epoca
    // continua sendo a mesma: confirmarPosse nunca deve lancar.
    await ctx.db.query(`UPDATE solicitacoes_emissao SET recuperacao_reivindicada_em = now() - interval '1 hour' WHERE id = $1`, [id]);

    const documento = await criarEAutorizarDocumento(ctx.db, ctx.provider, id, input, {
      confirmarPosse: confirmarPosseDireta(ctx.db, id, minhaEpoca),
    });
    assert.equal(documento.status, "autorizado");
    assert.equal(await contarDocumentos(ctx.db, id), 1);
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("C - cooldown expira ENQUANTO o primeiro worker ainda esta processando e um segundo reivindica: o worker antigo detecta a epoca divergente e aborta sem concluir, o novo conclui normalmente", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { espiao, contarChamadasAutorizar } = criarProviderEspiao(ctx.provider);
    const { id, input } = await inserirSolicitacaoOrfa(ctx, "fencing-c-1");
    const numeroAntes = await ultimoNumero(ctx);
    const epocaWorker1 = await reivindicarManualmente(ctx.db, id);

    const worker1PassouPrimeiraChecagem = criarPortao();
    const worker2Terminou = criarPortao();
    let chamadasConfirmarPosseWorker1 = 0;

    const confirmarPosseWorker1 = async () => {
      chamadasConfirmarPosseWorker1 += 1;
      const r = await ctx.db.query<{ recuperacao_epoca: number }>(
        `SELECT recuperacao_epoca FROM solicitacoes_emissao WHERE id = $1`,
        [id],
      );
      if (chamadasConfirmarPosseWorker1 === 1) {
        // Simula "worker1 passou a primeira checagem (nenhuma numeracao
        // consumida ainda) e comecou o trabalho caro (montar/assinar XML)" -
        // o teste aproveita esta pausa deterministica para fazer o cooldown
        // "expirar" e um segundo worker reivindicar de verdade, SEM sleep.
        worker1PassouPrimeiraChecagem.liberar();
        await worker2Terminou.aguardar();
      }
      if (r.rows[0]?.recuperacao_epoca !== epocaWorker1) {
        throw new ReivindicacaoPerdidaError(id);
      }
    };

    const chamadaWorker1 = criarEAutorizarDocumento(ctx.db, espiao, id, input, {
      confirmarPosse: confirmarPosseWorker1,
    });

    await worker1PassouPrimeiraChecagem.aguardar();
    await ctx.db.query(`UPDATE solicitacoes_emissao SET recuperacao_reivindicada_em = now() - interval '1 hour' WHERE id = $1`, [id]);
    const resultadoWorker2 = await recuperarUmaSolicitacaoOrfa(ctx.db, espiao);
    worker2Terminou.liberar();

    const erroWorker1 = await chamadaWorker1.then(
      () => null,
      (e) => e,
    );

    assert.ok(erroWorker1 instanceof ReivindicacaoPerdidaError, "o worker antigo deve abortar com ReivindicacaoPerdidaError, nunca concluir");
    assert.equal(resultadoWorker2.resultado, "retomada", "o segundo worker deve concluir normalmente");
    assert.equal(await contarDocumentos(ctx.db, id), 1, "nunca dois documentos para a mesma solicitacao");
    assert.equal(contarChamadasAutorizar(), 1, "o provider nunca deve ser chamado pelo worker que perdeu a reivindicacao");

    // Etapa 5.12 (achado de cobertura da auditoria da Etapa 5.11): worker1
    // passa na SUA PRIMEIRA checagem de posse (epoca ainda nao divergiu) e so
    // e detectado stale na SEGUNDA checagem, ja depois de ter consumido uma
    // numeracao - esse numero e desperdicado (nunca associado a nenhum
    // documento, nunca reutilizado). O worker2, vencedor, consome o seu
    // proprio numero normalmente. O total consumido e sempre 2, qualquer que
    // seja a ordem relativa de execucao entre os dois.
    const numeroDepois = await ultimoNumero(ctx);
    assert.equal(
      numeroDepois,
      numeroAntes + 2,
      "worker1 (abortado na segunda checagem) desperdica 1 numero; worker2 (vencedor) consome o numero efetivamente usado - nunca reutilizado, nunca duplicado",
    );
    // Nunca assume QUAL dos dois numeros (worker1 ou worker2) e o
    // efetivamente associado ao documento - a ordem relativa entre "worker1
    // retomar do portao e consumir seu numero (ja tarde, pois so chega a
    // obterProximoNumeroAtomico apos liberar o portao)" e "worker2 completar
    // seu proprio ciclo inteiro (incluindo sua propria numeracao)" nao e
    // garantida pelo desenho deste teste - so o TOTAL consumido (2) e
    // garantido. O que importa, e e verificado aqui: o documento final tem
    // exatamente UM dos dois numeros consumidos nesta disputa, nunca um
    // terceiro numero, nunca o mesmo numero duas vezes.
    const docNumero = await ctx.db.query<{ numero: string }>(
      `SELECT numero FROM documentos_fiscais WHERE solicitacao_id = $1`,
      [id],
    );
    assert.ok(
      Number(docNumero.rows[0].numero) > numeroAntes && Number(docNumero.rows[0].numero) <= numeroDepois,
      "o numero do documento final deve ser um dos dois numeros consumidos nesta disputa, nunca fora desse intervalo",
    );
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("D - (manipulacao sequencial e controlada de estado, NAO concorrencia real: as duas chamadas ocorrem uma apos a outra) uma segunda chamada encontra um documento que a primeira ja criou, apos o vinculo ser apagado manualmente para simular um crash (ON CONFLICT, achado 2): recupera o existente, cura o vinculo, nunca chama o provider de novo", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { espiao, contarChamadasAutorizar } = criarProviderEspiao(ctx.provider);
    const { id, input } = await inserirSolicitacaoOrfa(ctx, "fencing-d-1");

    const primeiraTentativa = await criarEAutorizarDocumento(ctx.db, espiao, id, input);
    assert.equal(primeiraTentativa.status, "autorizado");

    // Simula o crash do achado 2: o documento existe, mas o vinculo com a
    // solicitacao foi perdido (como se o processo tivesse morrido entre o
    // INSERT do documento e o UPDATE de solicitacoes_emissao.documento_id).
    await ctx.db.query(`UPDATE solicitacoes_emissao SET documento_id = NULL WHERE id = $1`, [id]);

    const numeroAntes = await ultimoNumero(ctx);
    const segundaTentativa = await criarEAutorizarDocumento(ctx.db, espiao, id, input);
    const numeroDepois = await ultimoNumero(ctx);

    assert.equal(segundaTentativa.documentoId, primeiraTentativa.documentoId, "deve devolver o MESMO documento, nunca criar outro");
    assert.equal(segundaTentativa.status, "autorizado");
    assert.equal(await contarDocumentos(ctx.db, id), 1, "nunca dois documentos para a mesma solicitacao");
    assert.equal(contarChamadasAutorizar(), 1, "o provider NUNCA deve ser chamado de novo para um documento ja existente");

    const vinculo = await ctx.db.query<{ documento_id: string | null }>(
      `SELECT documento_id FROM solicitacoes_emissao WHERE id = $1`,
      [id],
    );
    assert.equal(vinculo.rows[0].documento_id, primeiraTentativa.documentoId, "o vinculo deve ser curado para o documento correto");

    // Gap de numeracao documentado e aceito (Etapa 5.11, Bloco E): a segunda
    // tentativa consome um numero antes de descobrir o conflito - nunca
    // reutilizado por nenhum outro documento (UNIQUE em numeracao_controle
    // garante isso), so "perdido" por desenho.
    assert.equal(numeroDepois, numeroAntes + 1, "a tentativa perdedora desperdica um numero (gap documentado), mas nunca o reutiliza");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("E - worker ja sabe, antes de qualquer trabalho, que perdeu a reivindicacao: aborta sem consumir numeracao nem tocar documentos_fiscais", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { espiao, contarChamadasAutorizar } = criarProviderEspiao(ctx.provider);
    const { id, input } = await inserirSolicitacaoOrfa(ctx, "fencing-e-1");
    const numeroAntes = await ultimoNumero(ctx);

    const confirmarPosseJaPerdida = async () => {
      throw new ReivindicacaoPerdidaError(id);
    };

    await assert.rejects(
      criarEAutorizarDocumento(ctx.db, espiao, id, input, { confirmarPosse: confirmarPosseJaPerdida }),
      ReivindicacaoPerdidaError,
    );

    assert.equal(await ultimoNumero(ctx), numeroAntes, "nenhuma numeracao deve ser consumida quando a posse ja e detectada perdida antes de comecar");
    assert.equal(await contarDocumentos(ctx.db, id), 0, "nenhum documento deve ser criado");
    assert.equal(contarChamadasAutorizar(), 0, "o provider nunca deve ser chamado");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("F - recuperacao de orfa encontra um documento ja criado mas nunca vinculado (achado 2, via o fluxo PUBLICO recuperarUmaSolicitacaoOrfa): cura o vinculo e nunca duplica", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { id, input } = await inserirSolicitacaoOrfa(ctx, "fencing-f-1");

    // Documento criado diretamente (simulando que uma tentativa anterior
    // morreu exatamente entre o INSERT do documento e o UPDATE de vinculo),
    // SEM passar por criarEAutorizarDocumento - por isso documento_id
    // continua NULL e a solicitacao ainda e elegivel como orfa.
    const numeroAntes = await ultimoNumero(ctx);
    const doc = await ctx.db.query<{ id: string }>(
      `INSERT INTO documentos_fiscais
         (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status, xml, xml_assinado)
       VALUES ($1, $2, $3, 1, 999, 'simulacao', $4, 'pendente_retorno', '<xml/>', '<xml/>')
       RETURNING id`,
      [id, ctx.seed.serieId, ctx.seed.estabelecimentoId, "9".repeat(44)],
    );

    const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
    assert.equal(resultado.resultado, "retomada");
    if (resultado.resultado !== "retomada") return;
    assert.equal(resultado.documento.documentoId, doc.rows[0].id, "deve recuperar o documento JA EXISTENTE, nunca criar outro");
    assert.equal(await contarDocumentos(ctx.db, id), 1);

    const vinculo = await ctx.db.query<{ documento_id: string | null }>(
      `SELECT documento_id FROM solicitacoes_emissao WHERE id = $1`,
      [id],
    );
    assert.equal(vinculo.rows[0].documento_id, doc.rows[0].id, "o vinculo deve ser curado");

    // Etapa 5.12 (achado de cobertura da auditoria da Etapa 5.11): mesmo no
    // caminho PUBLICO de recuperacao, a confirmarPosse inicial passa
    // genuinamente (a epoca e de fato a atual - nunca houve disputa aqui), e
    // uma numeracao e reservada e descartada ANTES do INSERT revelar o
    // conflito - o numero manual 999 do documento recuperado nunca e tocado.
    const numeroDepois = await ultimoNumero(ctx);
    assert.equal(
      numeroDepois,
      numeroAntes + 1,
      "a recuperacao reserva e desperdica 1 numero antes de descobrir o conflito (gap documentado), mas nunca o reutiliza",
    );
    const docRecuperado = await ctx.db.query<{ numero: string }>(
      `SELECT numero FROM documentos_fiscais WHERE id = $1`,
      [doc.rows[0].id],
    );
    assert.equal(Number(docRecuperado.rows[0].numero), 999, "o documento recuperado mantem seu proprio numero original, nunca o numero desperdicado");
    void input;
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("G - documento ja criado E vinculado, mas ainda 'pendente_retorno' (Situacao 2): recuperarUmaSolicitacaoOrfa NUNCA toca essa solicitacao, mesmo sob reivindicacao concorrente", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { id } = await inserirSolicitacaoOrfa(ctx, "fencing-g-1");
    const doc = await ctx.db.query<{ id: string }>(
      `INSERT INTO documentos_fiscais
         (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente, chave_acesso, status, xml, xml_assinado)
       VALUES ($1, $2, $3, 1, 998, 'simulacao', $4, 'pendente_retorno', '<xml/>', '<xml/>')
       RETURNING id`,
      [id, ctx.seed.serieId, ctx.seed.estabelecimentoId, "8".repeat(44)],
    );
    await ctx.db.query(`UPDATE solicitacoes_emissao SET documento_id = $1 WHERE id = $2`, [doc.rows[0].id, id]);

    const resultados = await Promise.all(
      Array.from({ length: 3 }, () => recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider)),
    );
    assert.ok(
      resultados.every((r) => r.resultado === "nenhuma_orfa_elegivel"),
      "uma solicitacao com documento ja vinculado nunca e elegivel, mesmo presa para sempre em pendente_retorno (Situacao 2 permanece fora do escopo desta correcao)",
    );

    const r = await ctx.db.query<{ status: string }>(`SELECT status FROM documentos_fiscais WHERE id = $1`, [doc.rows[0].id]);
    assert.equal(r.rows[0].status, "pendente_retorno", "o documento permanece intocado, nunca reautorizado automaticamente");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("H - recuperacao de orfa cujo cenario simulado e 'timeout': erro_comunicacao e tratado normalmente, nunca confundido com reivindicacao perdida", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const input = montarSolicitacao(ctx, { identificadorIdempotencia: "fencing-h-1", cenarioSimulado: "timeout" });
    const payloadHash = calcularPayloadHash(SolicitacaoEmissaoSchema.parse(input));
    const r = await ctx.db.query<{ id: string }>(
      `INSERT INTO solicitacoes_emissao
         (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload, criado_em)
       VALUES ($1, $2, 'fencing-h-1', $3, $4::jsonb, now() - interval '60 seconds')
       RETURNING id`,
      [ctx.seed.sistemaComercialId, ctx.seed.estabelecimentoId, payloadHash, JSON.stringify(input)],
    );

    const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
    assert.equal(resultado.resultado, "retomada");
    if (resultado.resultado !== "retomada") return;
    assert.equal(resultado.documento.status, "erro_comunicacao", "um erro de comunicacao temporario deve ser tratado normalmente pela retomada, nunca interpretado como falha do mecanismo de reivindicacao");
    void r;
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("I - recuperacao repetida da MESMA solicitacao apos sucessivas reivindicacoes perdidas: tentativas_recuperacao cresce e, ao atingir o limite, a solicitacao fica permanentemente inelegivel (nunca duplica, nunca trava)", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { id, input } = await inserirSolicitacaoOrfa(ctx, "fencing-i-1");

    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS_RECUPERACAO; tentativa++) {
      const epoca = await reivindicarManualmente(ctx.db, id);
      // Forca esta tentativa a "perder" a reivindicacao antes de qualquer
      // trabalho, simulando um worker que morre repetidamente logo apos
      // reivindicar - exatamente o cenario que tentativas_recuperacao existe
      // para limitar.
      await ctx.db.query(`UPDATE solicitacoes_emissao SET recuperacao_epoca = recuperacao_epoca + 1 WHERE id = $1`, [id]);
      await assert.rejects(
        criarEAutorizarDocumento(ctx.db, ctx.provider, id, input, {
          confirmarPosse: confirmarPosseDireta(ctx.db, id, epoca),
        }),
        ReivindicacaoPerdidaError,
      );
      // Libera o cooldown para a proxima tentativa poder reivindicar de novo.
      await ctx.db.query(`UPDATE solicitacoes_emissao SET recuperacao_reivindicada_em = now() - interval '1 hour' WHERE id = $1`, [id]);
    }

    const linha = await ctx.db.query<{ tentativas_recuperacao: number }>(
      `SELECT tentativas_recuperacao FROM solicitacoes_emissao WHERE id = $1`,
      [id],
    );
    assert.equal(linha.rows[0].tentativas_recuperacao, MAX_TENTATIVAS_RECUPERACAO);

    const resultadoFinal = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
    assert.equal(resultadoFinal.resultado, "nenhuma_orfa_elegivel", "ao atingir o limite de tentativas, a solicitacao nunca mais e selecionada");
    assert.equal(await contarDocumentos(ctx.db, id), 0, "nenhum documento deve ter sido criado em nenhuma das tentativas perdidas");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("K - duas solicitacoes orfas DIFERENTES recuperadas simultaneamente: cada uma e tratada de forma independente, nunca ha confusao de epocas entre linhas diferentes", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { espiao, contarChamadasAutorizar } = criarProviderEspiao(ctx.provider);
    const orfa1 = await inserirSolicitacaoOrfa(ctx, "fencing-k-1", 60_000);
    const orfa2 = await inserirSolicitacaoOrfa(ctx, "fencing-k-2", 60_100);

    const [r1, r2] = await Promise.all([
      recuperarUmaSolicitacaoOrfa(ctx.db, espiao),
      recuperarUmaSolicitacaoOrfa(ctx.db, espiao),
    ]);

    assert.equal(r1.resultado, "retomada");
    assert.equal(r2.resultado, "retomada");
    const idsRetomados = [r1, r2]
      .map((r) => (r.resultado === "retomada" ? r.solicitacaoId : null))
      .sort();
    assert.deepEqual(idsRetomados, [orfa1.id, orfa2.id].sort());
    assert.equal(await contarDocumentos(ctx.db, orfa1.id), 1);
    assert.equal(await contarDocumentos(ctx.db, orfa2.id), 1);
    assert.equal(contarChamadasAutorizar(), 2, "cada orfa deve gerar exatamente uma chamada ao provider, nunca mais");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("L - falha de conexao durante a reivindicacao (antes do COMMIT): a transacao e revertida, epoca e tentativas NUNCA avancam, a solicitacao continua elegivel para um proximo worker", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { id } = await inserirSolicitacaoOrfa(ctx, "fencing-l-1");

    // Simula uma conexao que cai no meio da transacao de reivindicacao -
    // exatamente o que o try/ROLLBACK de recuperarUmaSolicitacaoOrfa foi
    // feito para cobrir. Nunca chega a commitar nada.
    const client = await ctx.db.connect();
    try {
      await client.query("BEGIN");
      await client.query(`SELECT 1 FROM solicitacoes_emissao WHERE id = $1 FOR UPDATE`, [id]);
      await client.query(
        `UPDATE solicitacoes_emissao SET tentativas_recuperacao = tentativas_recuperacao + 1, recuperacao_epoca = recuperacao_epoca + 1 WHERE id = $1`,
        [id],
      );
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    const linha = await ctx.db.query<{ tentativas_recuperacao: number; recuperacao_epoca: number }>(
      `SELECT tentativas_recuperacao, recuperacao_epoca FROM solicitacoes_emissao WHERE id = $1`,
      [id],
    );
    assert.equal(linha.rows[0].tentativas_recuperacao, 0, "nenhuma tentativa deve ser contabilizada apos ROLLBACK");
    assert.equal(linha.rows[0].recuperacao_epoca, 0, "a epoca nunca avanca apos ROLLBACK");

    const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, ctx.provider);
    assert.equal(resultado.resultado, "retomada", "a solicitacao continua elegivel e e retomada normalmente por um proximo worker");
    assert.equal(await contarDocumentos(ctx.db, id), 1);
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});

test("M - (Etapa 5.12, item 4 do pedido) processo e interrompido ENTRE a reserva de numero e o INSERT do documento, sem qualquer conflito envolvido: o numero reservado nunca e reutilizado, e uma recuperacao posterior conclui normalmente sem duplicar nada", async () => {
  const ctx = await montarContextoPgReal();
  try {
    const { espiao, contarChamadasAutorizar } = criarProviderEspiao(ctx.provider);
    const { id } = await inserirSolicitacaoOrfa(ctx, "fencing-m-1");
    const numeroAntes = await ultimoNumero(ctx);

    // Nao existe, hoje, nenhum ponto de confirmarPosse ENTRE
    // obterProximoNumeroAtomico e o INSERT de documentos_fiscais - ambos
    // ficam dentro da MESMA chamada a criarEAutorizarDocumento (ver
    // emissao.ts). Por isso, para reproduzir fielmente (sem simulacao
    // enganosa) o estado exato que uma interrupcao real deixaria nesse
    // ponto, chamamos aqui a MESMA funcao de producao
    // (obterProximoNumeroAtomico) isoladamente, no mesmo lugar em que
    // criarEAutorizarDocumento a chamaria, e simplesmente paramos - nunca
    // chamamos criarEAutorizarDocumento para esta "tentativa". Isso reproduz
    // o estado real: a reserva de numero e sua PROPRIA transacao,
    // ja commitada (numeracao.ts) e totalmente independente de qualquer
    // INSERT subsequente - exatamente por isso o gap e possivel.
    //
    // Passo 1 (reivindica a solicitacao):
    await reivindicarManualmente(ctx.db, id);
    // Passo 2 (reserva numero fiscal, transacao propria ja commitada):
    const { numero: numeroDesperdicado } = await obterProximoNumeroAtomico(ctx.db, ctx.seed.serieId, "simulacao");
    assert.equal(numeroDesperdicado, numeroAntes + 1);
    // Passo 3 (processo interrompido): nada mais acontece aqui - nenhum
    // INSERT em documentos_fiscais, nenhuma chamada ao provider.

    // Passo 4/5 (confirma o estado coerente apos a interrupcao):
    assert.equal(await contarDocumentos(ctx.db, id), 0, "nenhum documento deve existir apos a interrupcao simulada");
    const antesDaRecuperacao = await ctx.db.query<{ documento_id: string | null }>(
      `SELECT documento_id FROM solicitacoes_emissao WHERE id = $1`,
      [id],
    );
    assert.equal(antesDaRecuperacao.rows[0].documento_id, null, "a solicitacao permanece sem documento vinculado apos a interrupcao");
    // Libera o cooldown para que uma recuperacao real e completa (passo 6)
    // possa, de fato, selecionar esta solicitacao de novo.
    await ctx.db.query(`UPDATE solicitacoes_emissao SET recuperacao_reivindicada_em = now() - interval '1 hour' WHERE id = $1`, [id]);

    // Passo 6 (recuperacao posterior, pelo fluxo PUBLICO real e completo):
    const resultado = await recuperarUmaSolicitacaoOrfa(ctx.db, espiao);
    assert.equal(resultado.resultado, "retomada", "a recuperacao posterior deve concluir normalmente, criando o documento que faltava");
    if (resultado.resultado !== "retomada") return;

    assert.equal(await contarDocumentos(ctx.db, id), 1, "nenhuma duplicacao de documento");
    assert.equal(contarChamadasAutorizar(), 1, "nenhuma autorizacao duplicada");

    const numeroDepois = await ultimoNumero(ctx);
    assert.equal(
      numeroDepois,
      numeroAntes + 2,
      "o numero desperdicado na interrupcao nunca e reutilizado - a recuperacao bem-sucedida consome um numero NOVO e distinto",
    );
    const docFinal = await ctx.db.query<{ numero: string }>(
      `SELECT numero FROM documentos_fiscais WHERE solicitacao_id = $1`,
      [id],
    );
    assert.notEqual(
      Number(docFinal.rows[0].numero),
      numeroDesperdicado,
      "o documento final nunca recebe o numero que foi desperdicado na interrupcao",
    );

    const vinculoFinal = await ctx.db.query<{ documento_id: string | null }>(
      `SELECT documento_id FROM solicitacoes_emissao WHERE id = $1`,
      [id],
    );
    assert.ok(vinculoFinal.rows[0].documento_id, "o estado final da solicitacao deve ficar coerente, vinculado ao documento criado");
  } finally {
    await encerrarContextoPgReal(ctx);
  }
});
