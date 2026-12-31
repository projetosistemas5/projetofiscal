/**
 * Recuperacao de solicitacoes "orfas" (Etapa 5.10, Bloco C - infraestrutura
 * para a JANELA 1 mapeada em RELATORIO_DIAGNOSTICO_ETAPA_5_9.md, Bloco C):
 * uma solicitacao foi registrada em solicitacoes_emissao (achado P1, Etapa
 * 5.8), mas o processo que a criou morreu ANTES de criar/vincular o
 * documento (`documento_id` continua NULL). Como nenhum XML chegou a ser
 * criado nesse caso, NENHUMA transmissao pode ter ocorrido - e por isso esta
 * e a UNICA janela que esta etapa considera segura para retomar
 * automaticamente (ver JANELA 2, documentada mas explicitamente NAO
 * implementada em `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md`).
 *
 * Esta rotina NUNCA e chamada automaticamente por nenhum fluxo existente
 * (emissao.ts, fila.ts, rotas HTTP) - e uma funcao exportada, de invocacao
 * controlada (preparacao de arquitetura, nao automacao, conforme o pedido da
 * Etapa 5.10), pensada para um futuro job/scheduler ainda nao implementado.
 */
import type { PgLike, PgClientLike } from "@motor-fiscal/database";
import type { FiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { criarEAutorizarDocumento } from "./emissao.js";
import { SolicitacaoEmissaoSchema, ReivindicacaoPerdidaError, type ResultadoEmissao } from "./tiposApi.js";

/**
 * Nunca tenta recuperar uma solicitacao mais nova que este limiar - uma
 * solicitacao recem-criada pode simplesmente estar em andamento NORMAL
 * (dentro do proprio fluxo de emitirDocumentoSimulado, que tambem passa por
 * um instante com documento_id NULL antes de criar o documento - ver linha
 * do tempo em RELATORIO_DIAGNOSTICO_ETAPA_5_9.md, Bloco B). Tentar retomar
 * uma solicitacao que na verdade so esta demorando normalmente desperdicaria
 * um numero fiscal (nova chamada a obterProximoNumeroAtomico) sem necessidade.
 * 5000ms e generosamente maior que qualquer tempo de processamento observado
 * nos diagnosticos desta e da etapa anterior (dezenas a poucas centenas de ms).
 */
export const LIMIAR_ORFA_PADRAO_MS = 5000;

/** Numero maximo de tentativas de recuperacao por solicitacao - protege contra
 * uma solicitacao sistematicamente irrecuperavel (ex.: payload corrompido)
 * sendo tentada para sempre, mesmo espaçadas no tempo. Mesmo espirito de
 * MAX_TENTATIVAS em fila.ts, numero independente (dominios diferentes). */
export const MAX_TENTATIVAS_RECUPERACAO = 3;

/**
 * ACHADO (Etapa 5.10, Bloco D - exposto por teste de concorrencia REAL contra
 * PostgreSQL, nunca reproduzivel em pg-mem por ser single-threaded): a
 * primeira versao desta rotina reivindicava uma orfa so incrementando
 * `tentativas_recuperacao` e liberando o lock da linha logo em seguida (para
 * nunca prender a criacao do documento dentro do lock de reivindicacao) -
 * mas Workers concorrentes que ficaram bloqueados no MESMO `FOR UPDATE`
 * destravavam, reavaliavam o WHERE contra a linha ja commitada (ex.:
 * tentativas_recuperacao=1, ainda `< MAX_TENTATIVAS_RECUPERACAO=3`) e a
 * reivindicavam de NOVO - duas chamadas a criarEAutorizarDocumento() para a
 * MESMA solicitacao, violando UNIQUE(solicitacao_id) (achado M3). Corrigido
 * fechando a janela entre o COMMIT da reivindicacao e o COMMIT da criacao do
 * documento com `recuperacao_reivindicada_em`: enquanto "recente" (dentro
 * deste cooldown), a linha fica fora da selecao - generosamente maior que
 * qualquer duracao observada de criarEAutorizarDocumento (dezenas a poucas
 * centenas de ms), mas finito, para nunca prender para sempre uma orfa cujo
 * processo de retomada tambem morreu no meio do caminho (nesse caso, uma
 * chamada FUTURA, apos o cooldown, pode tentar de novo - ate
 * MAX_TENTATIVAS_RECUPERACAO).
 */
export const COOLDOWN_REIVINDICACAO_MS = 10_000;

export type ResultadoRecuperacaoOrfa =
  | { resultado: "nenhuma_orfa_elegivel" }
  | { resultado: "ja_resolvida_por_outro_caminho"; solicitacaoId: string }
  | { resultado: "reivindicacao_perdida"; solicitacaoId: string }
  | { resultado: "retomada"; solicitacaoId: string; documento: ResultadoEmissao };

/**
 * Etapa 5.11 (correcao do achado critico 1 de RELATORIO_AUDITORIA_ETAPA_5_10.md):
 * verifica se `minhaEpoca` ainda e a epoca ATUAL de reivindicacao da
 * solicitacao - se nao for, outra reivindicacao (de outro worker, apos o
 * cooldown expirar) ja sucedeu a nossa, e esta chamada deve abortar.
 *
 * Deliberadamente NAO verifica aqui se `documento_id` ja foi preenchido -
 * esse caso (achado 2) e tratado de forma mais completa e definitiva dentro
 * do proprio criarEAutorizarDocumento (ON CONFLICT DO NOTHING + cura do
 * vinculo), que tambem cobre o caso em que o documento existe mas o vinculo
 * ainda nao foi feito (o que esta consulta, sozinha, nao distinguiria de
 * "ainda nao existe nada").
 */
async function confirmarPosseDaReivindicacao(
  db: PgLike,
  solicitacaoId: string,
  minhaEpoca: number,
): Promise<void> {
  const r = await db.query<{ recuperacao_epoca: number }>(
    `SELECT recuperacao_epoca FROM solicitacoes_emissao WHERE id = $1`,
    [solicitacaoId],
  );
  const epocaAtual = r.rows[0]?.recuperacao_epoca;
  if (epocaAtual !== minhaEpoca) {
    throw new ReivindicacaoPerdidaError(solicitacaoId);
  }
}

/**
 * Tenta recuperar UMA solicitacao orfa (documento_id NULL, mais antiga que
 * `limiarMs`, com menos de MAX_TENTATIVAS_RECUPERACAO tentativas anteriores).
 *
 * Protocolo de reivindicacao (Etapa 5.10, Bloco C, com a correcao da Etapa
 * 5.11 - "evitar que dois workers recuperem a mesma solicitacao
 * simultaneamente" E "impedir que um worker antigo conclua a operacao depois
 * de perder a reivindicacao"): usa uma transacao dedicada com
 * `SELECT ... FOR UPDATE` (sem SKIP LOCKED, pelo MESMO motivo e no MESMO
 * padrao ja usado em fila.ts) para, atomicamente, marcar a tentativa
 * (incrementar `tentativas_recuperacao`), renovar o cooldown
 * (`recuperacao_reivindicada_em`) E incrementar o fencing token
 * (`recuperacao_epoca`), capturando o novo valor como `minhaEpoca`.
 *
 * O cooldown decide SO quando uma nova reivindicacao pode comecar (sem ele,
 * o bug pre-Etapa-5.10 reaparece: workers destravando do mesmo FOR UPDATE
 * reivindicariam a mesma linha repetidamente). O fencing token resolve o
 * problema DIFERENTE e explicitamente pedido na Etapa 5.11: se o cooldown
 * expirar e outro worker reivindicar de novo (ex.: porque este worker
 * morreu, ou porque esta demorando mais que o cooldown), ESTE worker nao
 * fica sabendo por timestamp nenhum - fica sabendo porque, ao reconfirmar
 * sua posse (confirmarPosseDaReivindicacao, chamada dentro de
 * criarEAutorizarDocumento antes de consumir numeracao e de novo antes do
 * INSERT do documento), a epoca no banco ja nao e mais a que ele capturou.
 * Isso NUNCA depende so de decorrer tempo: depende de uma comparacao exata
 * de um contador que so e incrementado dentro de uma transacao serializada
 * pelo lock da linha - portanto, a qualquer instante, existe no maximo UMA
 * epoca "atual", e um worker cuja epoca capturada diverge da atual sabe, com
 * certeza, que nao e mais o dono legitimo da reivindicacao.
 *
 * CORRECAO (Etapa 5.12, apos auditoria independente da Etapa 5.11): o
 * fencing token DETECTA uma reivindicacao superada e impede que o worker
 * prossiga ALEM de uma chamada a confirmarPosse - mas confirmarPosse nunca
 * roda na MESMA transacao de obterProximoNumeroAtomico nem do INSERT de
 * documentos_fiscais (ver criarEAutorizarDocumento em emissao.ts). Existe uma
 * janela real entre uma checagem de posse bem-sucedida e a operacao seguinte:
 * um worker "tecnicamente superado" por epoca pode, se seu INSERT chegar ao
 * banco antes de uma proxima checagem o reprovar, ainda vencer a corrida do
 * ON CONFLICT e concluir a operacao (numerar, montar XML, chamar o
 * provider). O fencing token sozinho NUNCA elimina essa janela por completo -
 * quem a fecha, de forma absoluta e incondicional, e sempre o
 * UNIQUE(solicitacao_id) + ON CONFLICT DO NOTHING do INSERT (nunca mais de um
 * worker pode receber uma linha em RETURNING para a mesma solicitacao_id,
 * entao nunca mais de um pode chamar provider.autorizar()). Ver
 * docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md (secao 2.2, nota de
 * atualizacao) para a analise completa desta janela.
 *
 * Nunca duplica solicitacao (reaproveita o id existente, nunca insere uma
 * nova linha) nem documento (criarEAutorizarDocumento sempre cria no maximo
 * um, e o UNIQUE(solicitacao_id) de documentos_fiscais, agora tratado via
 * ON CONFLICT DO NOTHING, continua a ultima linha de defesa estrutural -
 * achado M3 / achados 1 e 2 da auditoria da Etapa 5.10). Nunca chama
 * provider.autorizar() para um documento ja existente.
 */
export async function recuperarUmaSolicitacaoOrfa(
  db: PgLike,
  provider: FiscalAuthorizationProvider,
  opcoes: { limiarMs?: number } = {},
): Promise<ResultadoRecuperacaoOrfa> {
  const limiarMs = opcoes.limiarMs ?? LIMIAR_ORFA_PADRAO_MS;

  const client: PgClientLike = await db.connect();
  let alvo: { id: string; payload: unknown } | null = null;
  let minhaEpoca: number | null = null;
  try {
    await client.query("BEGIN");
    const r = await client.query<{ id: string; payload: unknown }>(
      `SELECT id, payload FROM solicitacoes_emissao
       WHERE documento_id IS NULL
         AND criado_em < now() - ($1 || ' milliseconds')::interval
         AND tentativas_recuperacao < $2
         AND (recuperacao_reivindicada_em IS NULL
              OR recuperacao_reivindicada_em < now() - ($3 || ' milliseconds')::interval)
       ORDER BY criado_em ASC
       LIMIT 1
       FOR UPDATE`,
      [String(limiarMs), MAX_TENTATIVAS_RECUPERACAO, String(COOLDOWN_REIVINDICACAO_MS)],
    );
    if (r.rows.length === 0) {
      await client.query("COMMIT");
      return { resultado: "nenhuma_orfa_elegivel" };
    }
    alvo = r.rows[0];
    const atualizado = await client.query<{ recuperacao_epoca: number }>(
      `UPDATE solicitacoes_emissao
       SET tentativas_recuperacao = tentativas_recuperacao + 1,
           recuperacao_reivindicada_em = now(),
           recuperacao_epoca = recuperacao_epoca + 1
       WHERE id = $1
       RETURNING recuperacao_epoca`,
      [alvo.id],
    );
    minhaEpoca = atualizado.rows[0].recuperacao_epoca;
    await client.query("COMMIT");
  } catch (erro) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }

  // Confirmacao final, fora da transacao de reivindicacao (defesa extra -
  // nunca confia cegamente em que nada mudou entre o COMMIT acima e aqui):
  // se uma chamada normal (emitirDocumentoSimulado) resolveu a solicitacao
  // nesse meio-tempo, nunca cria um segundo documento. Esta checagem e so
  // uma otimizacao (evita gastar numeracao/XML quando ja se sabe de
  // antemao que ha um vinculo) - o caso em que o documento existe mas o
  // vinculo NAO foi feito (achado 2) continua coberto, de forma completa,
  // dentro de criarEAutorizarDocumento.
  const confere = await db.query<{ documento_id: string | null }>(
    `SELECT documento_id FROM solicitacoes_emissao WHERE id = $1`,
    [alvo.id],
  );
  if (confere.rows[0]?.documento_id) {
    return { resultado: "ja_resolvida_por_outro_caminho", solicitacaoId: alvo.id };
  }

  const input = SolicitacaoEmissaoSchema.parse(alvo.payload);
  const idAlvo = alvo.id;
  const epocaCapturada = minhaEpoca;
  try {
    const documento = await criarEAutorizarDocumento(db, provider, idAlvo, input, {
      confirmarPosse: () => confirmarPosseDaReivindicacao(db, idAlvo, epocaCapturada),
    });
    return { resultado: "retomada", solicitacaoId: idAlvo, documento };
  } catch (erro) {
    if (erro instanceof ReivindicacaoPerdidaError) {
      return { resultado: "reivindicacao_perdida", solicitacaoId: idAlvo };
    }
    throw erro;
  }
}
