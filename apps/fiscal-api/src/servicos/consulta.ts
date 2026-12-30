import type { PgLike } from "@motor-fiscal/database";

export interface SituacaoDocumento {
  encontrado: boolean;
  chaveAcesso?: string;
  status?: string;
  protocolo?: string;
  codigoRejeicao?: string;
  motivoRejeicao?: string;
}

export async function consultarSituacaoPorChave(
  db: PgLike,
  chaveAcesso: string,
): Promise<SituacaoDocumento> {
  const r = await db.query<{
    chave_acesso: string;
    status: string;
    protocolo: string | null;
    codigo_rejeicao: string | null;
    motivo_rejeicao: string | null;
  }>(
    `SELECT chave_acesso, status, protocolo, codigo_rejeicao, motivo_rejeicao
     FROM documentos_fiscais WHERE chave_acesso = $1`,
    [chaveAcesso],
  );
  const doc = r.rows[0];
  if (!doc) {
    return { encontrado: false };
  }
  return {
    encontrado: true,
    chaveAcesso: doc.chave_acesso,
    status: doc.status,
    protocolo: doc.protocolo ?? undefined,
    codigoRejeicao: doc.codigo_rejeicao ?? undefined,
    motivoRejeicao: doc.motivo_rejeicao ?? undefined,
  };
}
