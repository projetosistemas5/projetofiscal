/**
 * Etapa 4.2, migration 0010 - verificacoes especificas da propria migration (nao da logica de
 * aplicacao): a busca dinamica da constraint de sistemas_comerciais.permissoes encontrou e
 * substituiu a constraint certa (preservando as 8 permissoes antigas e aceitando as 2 novas);
 * a tabela nova (idempotencia_sessoes_configuracao_fiscal) ficou protegida por RLS exatamente
 * como as demais tabelas sensiveis do projeto (api_keys, sessoes_configuracao_fiscal etc.); e
 * o trigger de e-mail (migration 0009) foi redefinido preservando o comportamento, so
 * acrescentando o ERRCODE 'MF001'.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
} from "./apoioCertificadosPg.js";

test("sistemas_comerciais.permissoes aceita as 2 novas operacoes E continua aceitando as 8 antigas", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    await assert.doesNotReject(
      ctx.db.query(
        `INSERT INTO sistemas_comerciais (nome, empresa_id, situacao, permissoes) VALUES
         ('Teste 0010 - todas', $1, 'ativo', ARRAY[
           'consultar_estabelecimentos_autorizados','consultar_configuracoes_fiscais','emitir_nfce',
           'consultar_situacao_emissao','consultar_documentos_fiscais','consultar_xml',
           'solicitar_cancelamento','consultar_eventos_fiscais',
           'solicitar_configuracao_fiscal','gerenciar_sessao_configuracao_fiscal'
         ]::text[])`,
        [ctx.seed.empresaId],
      ),
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("sistemas_comerciais.permissoes continua rejeitando qualquer valor fora da lista (0008+0010 combinadas)", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    await assert.rejects(
      ctx.db.query(
        `INSERT INTO sistemas_comerciais (nome, empresa_id, situacao, permissoes) VALUES
         ('Teste 0010 - invalido', $1, 'ativo', ARRAY['isto_nao_existe']::text[])`,
        [ctx.seed.empresaId],
      ),
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("idempotencia_sessoes_configuracao_fiscal: papel authenticated (sem BYPASSRLS) nunca ve nem grava linhas, mesmo tendo GRANT de base", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  const client = await ctx.db.connect();
  try {
    const sistemaComercialId = randomUUID();
    await ctx.db.query(
      `INSERT INTO sistemas_comerciais (id, nome, empresa_id, situacao) VALUES ($1, 'Teste RLS', $2, 'ativo')`,
      [sistemaComercialId, ctx.seed.empresaId],
    );

    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL ROLE authenticated");

      // GRANT de base existe (migration 0004, ALTER DEFAULT PRIVILEGES) - se nao existisse,
      // isto falharia com "permission denied" em vez de devolver 0 linhas. A camada que
      // efetivamente bloqueia aqui e a RLS (habilitada, sem nenhuma policy para authenticated).
      const leitura = await client.query(`SELECT * FROM idempotencia_sessoes_configuracao_fiscal`);
      assert.equal(leitura.rows.length, 0, "RLS sem policy para authenticated deve ocultar todas as linhas");

      await assert.rejects(
        client.query(
          `INSERT INTO idempotencia_sessoes_configuracao_fiscal
             (sistema_comercial_id, chave_idempotencia, estabelecimento_id, hash_conteudo, sessao_id, status_http, resposta_envelope, expira_em)
           VALUES ($1, 'x', $2, 'y', $2, 201, '{}'::jsonb, now() + interval '1 hour')`,
          [sistemaComercialId, randomUUID()],
        ),
        /row-level security|permission denied/i,
        "RLS sem policy de INSERT para authenticated deve rejeitar a escrita",
      );
    } finally {
      await client.query("ROLLBACK");
    }
  } finally {
    client.release();
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("idempotencia_sessoes_configuracao_fiscal: papel anon nao tem nenhum GRANT (permission denied, nunca apenas 0 linhas)", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  const client = await ctx.db.connect();
  try {
    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL ROLE anon");
      await assert.rejects(
        client.query(`SELECT * FROM idempotencia_sessoes_configuracao_fiscal`),
        /permission denied/i,
      );
    } finally {
      await client.query("ROLLBACK");
    }
  } finally {
    client.release();
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("trigger de e-mail (migration 0009, redefinido pela 0010): excecao carrega o ERRCODE 'MF001' quando o estabelecimento referenciado nao existe", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const sistemaComercialId = randomUUID();
    await ctx.db.query(
      `INSERT INTO sistemas_comerciais (id, nome, empresa_id, situacao) VALUES ($1, 'Teste MF001', $2, 'ativo')`,
      [sistemaComercialId, ctx.seed.empresaId],
    );

    // Forca o ramo "v_email IS NULL" do trigger diretamente: um estabelecimento_id
    // inexistente faz o SELECT INTO da funcao nao encontrar nenhuma linha (v_email permanece
    // NULL) - o trigger BEFORE INSERT dispara ANTES da checagem de FK (ordem de disparo do
    // Postgres: BEFORE ROW do usuario antes dos triggers internos de constraint), entao o
    // ERRCODE 'MF001' e observavel aqui mesmo sem violar a FK primeiro. Na aplicacao real
    // (sessoesConfiguracaoFiscal.ts) este ramo e inalcancavel em operacao normal, porque
    // estabelecimentos.email e NOT NULL desde a migration 0001 - risco residual documentado
    // no relatorio desta etapa, nao escondido.
    await assert.rejects(
      ctx.db.query(
        `INSERT INTO sessoes_configuracao_fiscal (estabelecimento_id, ambiente, token_hash, criado_por_tipo, criado_por_sistema_comercial_id, expira_em)
         VALUES ($1, 'homologacao', 'hash-ficticio', 'sistema_comercial', $2, now() + interval '1 hour')`,
        [randomUUID(), sistemaComercialId],
      ),
      (erro: unknown) => {
        assert.equal((erro as { code?: string }).code, "MF001");
        return true;
      },
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});
