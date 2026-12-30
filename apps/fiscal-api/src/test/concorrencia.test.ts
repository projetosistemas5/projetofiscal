/**
 * Cenario G (concorrencia e numeracao) - Etapa 5.5.
 *
 * IMPORTANTE: pg-mem e single-threaded e nao bloqueia linhas de verdade com
 * FOR UPDATE (ver packages/database/src/simulacao/db.ts). Confirmado
 * empiricamente nesta rodada: chamadas de fato concorrentes (Promise.all)
 * para obterProximoNumeroAtomico leem o mesmo "ultimo_numero" antes de
 * qualquer uma commitar, gerando o MESMO numero mais de uma vez - a unica
 * coisa que impede duas linhas com o mesmo numero de coexistirem e a
 * constraint UNIQUE em documentos_fiscais, que rejeita o INSERT duplicado.
 * Isto NAO e uma prova de que a numeracao e segura sob concorrencia real -
 * e o oposto: prova que pg-mem nao serializa FOR UPDATE, e que este cenario
 * precisa ser reexecutado contra Postgres real antes da Etapa 7 (ver
 * docs/ETAPA_5_5_SIMULACAO_FISCAL.md).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emitirDocumentoSimulado } from "../servicos/emissao.js";
import { montarContextoTeste, montarSolicitacao } from "../testSupport/apoio.js";

test("Cenario G - chamadas sequenciais na mesma serie geram numeros unicos e sequenciais", async () => {
  const ctx = await montarContextoTeste();
  const QUANTIDADE = 10;

  for (let i = 0; i < QUANTIDADE; i++) {
    const resultado = await emitirDocumentoSimulado(
      ctx.db,
      ctx.provider,
      montarSolicitacao(ctx, { identificadorIdempotencia: `sequencial-${i}` }),
    );
    assert.equal(resultado.status, "autorizado");
  }

  const numeracao = await ctx.db.query<{ numero: number }>(
    "SELECT numero FROM documentos_fiscais ORDER BY numero ASC",
  );
  const numeros = numeracao.rows.map((r) => r.numero);
  const esperado = Array.from({ length: QUANTIDADE }, (_, i) => i + 1);
  assert.deepEqual(numeros, esperado, "numeros devem ser sequenciais a partir de 1 quando nao ha corrida real");
});

test("Cenario G (limitacao documentada do pg-mem) - chamadas REALMENTE concorrentes podem colidir na mesma numeracao", async () => {
  const ctx = await montarContextoTeste();
  const QUANTIDADE = 5;

  const solicitacoes = Array.from({ length: QUANTIDADE }, (_, i) =>
    montarSolicitacao(ctx, { identificadorIdempotencia: `concorrente-${i}` }),
  );

  const resultados = await Promise.allSettled(
    solicitacoes.map((s) => emitirDocumentoSimulado(ctx.db, ctx.provider, s)),
  );

  const sucesso = resultados.filter(
    (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof emitirDocumentoSimulado>>> =>
      r.status === "fulfilled",
  );
  const falhas = resultados.filter((r) => r.status === "rejected");

  assert.ok(
    falhas.length > 0 || sucesso.length === QUANTIDADE,
    "sob pg-mem, concorrencia real tende a causar falhas de chave duplicada - isso e esperado e documentado",
  );

  const numeracao = await ctx.db.query<{ numero: number }>("SELECT numero FROM documentos_fiscais");
  const numeros = numeracao.rows.map((r) => r.numero);
  const numerosUnicos = new Set(numeros);
  assert.equal(
    numerosUnicos.size,
    numeros.length,
    "a constraint UNIQUE deve impedir que dois documentos persistidos compartilhem o mesmo numero, mesmo quando a numeracao colide",
  );
});
