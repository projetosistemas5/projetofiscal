/**
 * Helper de teste para os servicos de certificados/CSC/configuracao fiscal (Etapa 3) -
 * aplica as migrations REAIS (0001..000N), nao o schema reduzido de simulacao (ver
 * packages/database/src/postgresReal/migrationsReais.ts para a justificativa). Equivalente,
 * para estes servicos, ao apoioPg.ts existente (que usa o schema de simulacao para os testes
 * de emissao/numeracao).
 */
import { randomUUID } from "node:crypto";
import {
  obterUrlDeTesteOuFalhar,
  criarPoolPostgresReal,
  encerrarPoolPostgresReal,
} from "@motor-fiscal/database/dist/postgresReal/conexaoTeste.js";
import {
  aplicarMigrationsReais,
  limparMigrationsReais,
} from "@motor-fiscal/database/dist/postgresReal/migrationsReais.js";
import type { PgLike } from "@motor-fiscal/database";

export interface SeedCertificadosFicticio {
  empresaId: string;
  estabelecimentoId: string;
  cnpjEstabelecimento: string;
  serieId: string;
}

export interface ContextoCertificadosPgReal {
  db: PgLike;
  seed: SeedCertificadosFicticio;
}

/** CNPJ ficticio usado tanto no seed quanto nos certificados de teste gerados por forge. */
export const CNPJ_ESTABELECIMENTO_TESTE = "12345678000199";

async function seedMinimo(db: PgLike): Promise<SeedCertificadosFicticio> {
  const empresaId = randomUUID();
  const estabelecimentoId = randomUUID();
  const serieId = randomUUID();
  const cnpjRaiz = CNPJ_ESTABELECIMENTO_TESTE.slice(0, 8);

  await db.query(
    `INSERT INTO empresas (id, cnpj_raiz, razao_social, regime_tributario) VALUES ($1, $2, $3, $4)`,
    [empresaId, cnpjRaiz, "EMPRESA FICTICIA DE TESTE LTDA", 3],
  );

  await db.query(
    `INSERT INTO estabelecimentos
       (id, empresa_id, cnpj, razao_social, inscricao_estadual, uf, codigo_ibge_municipio, endereco, ambiente_padrao, email)
     VALUES ($1, $2, $3, $4, '110000000', 'SP', '3550308', $5::jsonb, 'homologacao', 'fiscal@estabelecimento-teste.local')`,
    [
      estabelecimentoId,
      empresaId,
      CNPJ_ESTABELECIMENTO_TESTE,
      "ESTABELECIMENTO FICTICIO DE TESTE LTDA",
      JSON.stringify({ logradouro: "Rua Ficticia", numero: "100", bairro: "Centro" }),
    ],
  );

  await db.query(
    `INSERT INTO configuracoes_fiscais (estabelecimento_id, versao_qrcode, ambiente_ativo, serie_padrao)
     VALUES ($1, '2.00', 'homologacao', 1)`,
    [estabelecimentoId],
  );

  await db.query(`INSERT INTO series (id, estabelecimento_id, modelo, serie) VALUES ($1, $2, '65', 1)`, [
    serieId,
    estabelecimentoId,
  ]);
  for (const ambiente of ["homologacao", "producao"]) {
    await db.query(
      `INSERT INTO numeracao_controle (serie_id, ambiente, ultimo_numero) VALUES ($1, $2, 0)`,
      [serieId, ambiente],
    );
  }

  return { empresaId, estabelecimentoId, cnpjEstabelecimento: CNPJ_ESTABELECIMENTO_TESTE, serieId };
}

export async function montarContextoCertificadosPgReal(): Promise<ContextoCertificadosPgReal> {
  const url = obterUrlDeTesteOuFalhar();
  const db = criarPoolPostgresReal(url);
  await limparMigrationsReais(db);
  await aplicarMigrationsReais(db);
  const seed = await seedMinimo(db);
  return { db, seed };
}

/** Semeia um SEGUNDO estabelecimento ficticio independente, para os testes de isolamento. */
export async function semearSegundoEstabelecimento(
  db: PgLike,
  cnpj = "98765432000188",
): Promise<SeedCertificadosFicticio> {
  const empresaId = randomUUID();
  const estabelecimentoId = randomUUID();
  const serieId = randomUUID();

  await db.query(
    `INSERT INTO empresas (id, cnpj_raiz, razao_social, regime_tributario) VALUES ($1, $2, $3, $4)`,
    [empresaId, cnpj.slice(0, 8), "SEGUNDA EMPRESA FICTICIA LTDA", 3],
  );
  await db.query(
    `INSERT INTO estabelecimentos
       (id, empresa_id, cnpj, razao_social, inscricao_estadual, uf, codigo_ibge_municipio, endereco, ambiente_padrao, email)
     VALUES ($1, $2, $3, $4, '220000000', 'MG', '3106200', $5::jsonb, 'homologacao', 'fiscal@segundo-estabelecimento-teste.local')`,
    [
      estabelecimentoId,
      empresaId,
      cnpj,
      "SEGUNDO ESTABELECIMENTO FICTICIO LTDA",
      JSON.stringify({ logradouro: "Rua Ficticia 2", numero: "200" }),
    ],
  );
  await db.query(
    `INSERT INTO configuracoes_fiscais (estabelecimento_id, versao_qrcode, ambiente_ativo, serie_padrao)
     VALUES ($1, '2.00', 'homologacao', 1)`,
    [estabelecimentoId],
  );
  await db.query(`INSERT INTO series (id, estabelecimento_id, modelo, serie) VALUES ($1, $2, '65', 1)`, [
    serieId,
    estabelecimentoId,
  ]);

  return { empresaId, estabelecimentoId, cnpjEstabelecimento: cnpj, serieId };
}

export async function encerrarContextoCertificadosPgReal(ctx: ContextoCertificadosPgReal): Promise<void> {
  await encerrarPoolPostgresReal(ctx.db);
}
