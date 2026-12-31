/**
 * Reprocessamento de falhas temporarias (outbox simples), cenario C/11 da
 * Etapa 5.5. Politica: ate 3 tentativas; esgotadas, falha_terminal.
 *
 * Etapa 5.6: o cenario simulado persiste entre retentativas (lido de
 * documentos_fiscais.cenario_simulado), e o status final ao esgotar as
 * tentativas nunca transforma falha de comunicacao em rejeicao fiscal - ver
 * statusErroComunicacao.ts.
 *
 * IMPORTANTE: usa so "FOR UPDATE" (sem "SKIP LOCKED") porque pg-mem nao
 * implementa a clausula SKIP LOCKED (erro "AST nao totalmente lido" -
 * confirmado nesta rodada, ver docs/ETAPA_5_5_SIMULACAO_FISCAL.md secao 3.1).
 * Alem disso, o FOR UPDATE aqui e so estrutural - pg-mem nao bloqueia linhas
 * de verdade (ver numeracao.ts). Para um worker multiplo real (varios
 * processos chamando processarUmItemDaFila ao mesmo tempo), reavaliar o uso
 * de SKIP LOCKED contra Postgres real antes da Etapa 7 - nesta etapa so um
 * processo por vez chama esta funcao nos testes.
 */
import type { PgLike, PgClientLike } from "@motor-fiscal/database";
import type { FiscalAuthorizationProvider, CenarioSimulado } from "@motor-fiscal/fiscal-core";
import { statusFinalParaErroComunicacao } from "./statusErroComunicacao.js";

const MAX_TENTATIVAS = 3;

/**
 * Subconjunto TERMINAL/resolvido de documentos_fiscais.status (Etapa 5.8,
 * achado M5): um documento nesse estado nunca deve ser reprocessado nem
 * reautorizado, mesmo que uma tarefa 'pendente' inconsistente aponte para
 * ele. Deliberadamente NAO inclui 'pendente_retorno' nem 'erro_comunicacao' -
 * esses dois sao exatamente os estados em que o reprocessamento DEVE
 * continuar acontecendo.
 */
const STATUS_DOCUMENTO_JA_RESOLVIDOS = new Set(["cancelado", "autorizado", "rejeitado", "situacao_desconhecida"]);

export interface ResultadoProcessamentoFila {
  processados: number;
  concluidos: number;
  falhasTemporarias: number;
  falhasTerminais: number;
}

interface ItemFila {
  id: string;
  payload: { tipo: string; documentoId: string; chaveAcesso: string };
  tentativas: number;
}

export async function processarUmItemDaFila(
  db: PgLike,
  provider: FiscalAuthorizationProvider,
): Promise<"vazio" | "concluido" | "falha_temporaria" | "falha_terminal"> {
  const client: PgClientLike = await db.connect();
  let item: ItemFila | null = null;
  try {
    await client.query("BEGIN");
    const r = await client.query<{ id: string; payload: unknown; tentativas: number }>(
      `SELECT id, payload, tentativas FROM fila_processamento
       WHERE status = 'pendente' ORDER BY criado_em ASC LIMIT 1 FOR UPDATE`,
    );
    if (r.rows.length === 0) {
      await client.query("COMMIT");
      return "vazio";
    }
    const row = r.rows[0];
    item = {
      id: row.id,
      payload: row.payload as ItemFila["payload"],
      tentativas: row.tentativas,
    };
    await client.query(`UPDATE fila_processamento SET status = 'processando' WHERE id = $1`, [item.id]);
    await client.query("COMMIT");
  } catch (erro) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }

  if (!item) return "vazio";

  const docAtual = await db.query<{ xml_assinado: string; status: string; cenario_simulado: string | null }>(
    `SELECT xml_assinado, status, cenario_simulado FROM documentos_fiscais WHERE id = $1`,
    [item.payload.documentoId],
  );
  const doc = docAtual.rows[0];

  if (!doc || STATUS_DOCUMENTO_JA_RESOLVIDOS.has(doc.status)) {
    // Documento ja resolvido por outro caminho - nunca reprocessar duplicado,
    // e NUNCA chamar provider.autorizar() de novo para ele (Etapa 5.8, achado
    // M5 - RELATORIO_AUDITORIA_ETAPA_5_5.md). 'situacao_desconhecida' esta
    // nesta lista: mesmo que exista (por alguma inconsistencia) uma tarefa
    // 'pendente' na fila apontando para um documento ja em
    // 'situacao_desconhecida', esta guarda intercepta antes de qualquer nova
    // tentativa de autorizacao - nao implementa reconciliacao com o provider
    // (fora do escopo desta etapa), so impede uma segunda autorizacao indevida.
    await db.query(`UPDATE fila_processamento SET status = 'concluida' WHERE id = $1`, [item.id]);
    return "concluido";
  }

  // O cenario simulado persiste entre retentativas (Etapa 5.6, achado M2(i))
  // - reaproveita a coluna ja existente em documentos_fiscais, sem precisar
  // de uma coluna nova. Isso faz uma falha que se repete de verdade (ex.:
  // "timeout") continuar falhando a cada retentativa simulada, em vez de
  // sempre ser autorizada por padrao - permite testar o esgotamento das
  // tentativas de forma realista.
  const resultado = await provider.autorizar({
    chaveAcesso: item.payload.chaveAcesso,
    xmlAssinado: doc.xml_assinado,
    ambiente: "simulacao",
    cenarioSimulado: (doc.cenario_simulado as CenarioSimulado | null) ?? undefined,
  });

  if (resultado.tipo === "autorizado") {
    await db.query(
      `UPDATE documentos_fiscais SET status = 'autorizado', protocolo = $1, atualizado_em = now() WHERE id = $2`,
      [resultado.protocolo, item.payload.documentoId],
    );
    await db.query(`UPDATE fila_processamento SET status = 'concluida' WHERE id = $1`, [item.id]);
    return "concluido";
  }

  const novasTentativas = item.tentativas + 1;
  if (resultado.tipo === "erro_comunicacao" && resultado.temporario && novasTentativas < MAX_TENTATIVAS) {
    await db.query(
      `UPDATE fila_processamento SET status = 'pendente', tentativas = $1, erro = $2 WHERE id = $3`,
      [novasTentativas, resultado.motivo, item.id],
    );
    return "falha_temporaria";
  }

  await db.query(
    `UPDATE fila_processamento SET status = 'falha_terminal', tentativas = $1, erro = $2 WHERE id = $3`,
    [novasTentativas, resultado.motivo, item.id],
  );

  // Esgotar as tentativas NUNCA transforma uma falha de comunicacao em
  // rejeicao fiscal (Etapa 5.6, achado M2) - "rejeitado" so acontece aqui se
  // o proprio resultado desta ultima tentativa for, de fato, uma rejeicao
  // fiscal confirmada pelo provider. Para erro_comunicacao, o status final
  // vem de statusFinalParaErroComunicacao (ver comentario la): permanece
  // 'erro_comunicacao' se a falha for comprovadamente anterior a qualquer
  // transmissao, ou vira 'situacao_desconhecida' se houve transmissao
  // potencialmente realizada cujo desfecho real nunca foi confirmado.
  if (resultado.tipo === "rejeitado") {
    await db.query(
      `UPDATE documentos_fiscais SET status = 'rejeitado', codigo_rejeicao = $1, motivo_rejeicao = $2, atualizado_em = now() WHERE id = $3`,
      [resultado.codigo, resultado.motivo, item.payload.documentoId],
    );
  } else {
    const statusFinal = statusFinalParaErroComunicacao(resultado.transmissaoPotencialmenteRealizada);
    await db.query(
      `UPDATE documentos_fiscais SET status = $1, motivo_rejeicao = $2, atualizado_em = now() WHERE id = $3`,
      [statusFinal, resultado.motivo, item.payload.documentoId],
    );
  }
  return "falha_terminal";
}
