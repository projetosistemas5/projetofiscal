/**
 * Dados ficticios para o emissor de testes do Laboratorio Fiscal (Etapa 5.5,
 * secao 5 da autorizacao). Nunca um CNPJ/IE real de cliente - mesma pratica ja
 * usada em packages/shared/src/dadosFicticios.ts (Etapa 3).
 */
import type { PgLike } from "@motor-fiscal/database";

export interface EmissorFicticioSeed {
  empresaId: string;
  estabelecimentoId: string;
  produtoFiscalId: string;
  serieId: string;
  sistemaComercialId: string;
}

export async function seedEmissorFicticio(db: PgLike): Promise<EmissorFicticioSeed> {
  const empresa = await db.query<{ id: string }>(
    `INSERT INTO empresas (cnpj_raiz, razao_social, regime_tributario)
     VALUES ('11111111', 'COMERCIO EXEMPLO LTDA (SIMULACAO)', 3)
     RETURNING id`,
  );
  const empresaId = empresa.rows[0].id;

  const estabelecimento = await db.query<{ id: string }>(
    `INSERT INTO estabelecimentos
       (empresa_id, razao_social, cnpj, inscricao_estadual, uf, codigo_ibge_municipio, endereco)
     VALUES ($1, 'COMERCIO EXEMPLO LTDA (SIMULACAO)', '11111111000191', '0011111110011', 'MG', '3106200', $2::jsonb)
     RETURNING id`,
    [
      empresaId,
      JSON.stringify({
        xLgr: "RUA DE TESTE",
        nro: "100",
        xBairro: "CENTRO",
        cMun: "3106200",
        xMun: "BELO HORIZONTE",
        uf: "MG",
        cep: "30130000",
      }),
    ],
  );
  const estabelecimentoId = estabelecimento.rows[0].id;

  const produto = await db.query<{ id: string }>(
    `INSERT INTO produtos_fiscais (empresa_id, codigo_interno, ncm, origem, cfop_padrao, unidade)
     VALUES ($1, 'PROD-FICTICIO-001', '61091000', 0, '5102', 'UN')
     RETURNING id`,
    [empresaId],
  );
  const produtoFiscalId = produto.rows[0].id;

  const serie = await db.query<{ id: string }>(
    `INSERT INTO series (estabelecimento_id, modelo, serie) VALUES ($1, '65', 1) RETURNING id`,
    [estabelecimentoId],
  );
  const serieId = serie.rows[0].id;

  await db.query(`INSERT INTO numeracao_controle (serie_id, ambiente) VALUES ($1, 'simulacao')`, [
    serieId,
  ]);

  const sistemaComercial = await db.query<{ id: string }>(
    `INSERT INTO sistemas_comerciais (empresa_id, nome) VALUES ($1, 'Sistema Comercial Ficticio de Testes') RETURNING id`,
    [empresaId],
  );
  const sistemaComercialId = sistemaComercial.rows[0].id;

  return { empresaId, estabelecimentoId, produtoFiscalId, serieId, sistemaComercialId };
}
