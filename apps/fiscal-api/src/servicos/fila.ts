/**
 * Reprocessamento de falhas temporarias (outbox simples), cenario C/11 da
 * Etapa 5.5. Politica: ate 3 tentativas; esgotadas, falha_terminal.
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
import type { FiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";

const MAX_TENTATIVAS = 3;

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

  const docAtual = await db.query<{ xml_assinado: string; status: string }>(
    `SELECT xml_assinado, status FROM documentos_fiscais WHERE id = $1`,
    [item.payload.documentoId],
  );
  const doc = docAtual.rows[0];

  if (!doc || doc.status === "cancelado" || doc.status === "autorizado" || doc.status === "rejeitado") {
    // Documento ja resolvido por outro caminho - nunca reprocessar duplicado.
    await db.query(`UPDATE fila_processamento SET status = 'concluida' WHERE id = $1`, [item.id]);
    return "concluido";
  }

  const resultado = await provider.autorizar({
    chaveAcesso: item.payload.chaveAcesso,
    xmlAssinado: doc.xml_assinado,
    ambiente: "simulacao",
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

  const motivoFinal = resultado.tipo === "erro_comunicacao" ? resultado.motivo : resultado.motivo;
  await db.query(
    `UPDATE fila_processamento SET status = 'falha_terminal', tentativas = $1, erro = $2 WHERE id = $3`,
    [novasTentativas, motivoFinal, item.id],
  );
  if (resultado.tipo === "rejeitado") {
    await db.query(
      `UPDATE documentos_fiscais SET status = 'rejeitado', codigo_rejeicao = $1, motivo_rejeicao = $2, atualizado_em = now() WHERE id = $3`,
      [resultado.codigo, resultado.motivo, item.payload.documentoId],
    );
  }
  return "falha_terminal";
}
