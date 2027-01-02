import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ArmazenamentoCertificadosSupabase,
  ArquivoNaoEncontradoError,
  FalhaArmazenamentoSupabaseError,
  construirCaminhoPfx,
  type ClienteBucketStorage,
} from "../servicos/armazenamentoCertificados.js";

/**
 * Fake de `ClienteBucketStorage` que reproduz o FORMATO de retorno do SDK real
 * (`{ data, error }`, `download()` devolvendo algo com `.arrayBuffer()`) sem importar
 * @supabase/supabase-js - exercita de verdade a logica de mapeamento de erros do adaptador,
 * ao contrario de ArmazenamentoCertificadosMemoria (que e uma implementacao alternativa da
 * MESMA interface ArmazenamentoCertificados, nao um teste do adaptador Supabase em si).
 */
class BucketFicticio implements ClienteBucketStorage {
  private readonly arquivos = new Map<string, Buffer>();
  public falhaForcada: { operacao: "upload" | "download" | "remove"; mensagem: string } | null = null;

  async upload(caminho: string, dados: Buffer, opcoes: { contentType: string; upsert: boolean }) {
    if (this.falhaForcada?.operacao === "upload") {
      return { error: { message: this.falhaForcada.mensagem } };
    }
    if (!opcoes.upsert && this.arquivos.has(caminho)) {
      return { error: { message: "The resource already exists" } };
    }
    this.arquivos.set(caminho, Buffer.from(dados));
    return { error: null };
  }

  async download(caminho: string) {
    if (this.falhaForcada?.operacao === "download") {
      return { data: null, error: { message: this.falhaForcada.mensagem } };
    }
    const conteudo = this.arquivos.get(caminho);
    if (!conteudo) {
      return { data: null, error: { message: "Object not found" } };
    }
    return {
      data: {
        async arrayBuffer() {
          return conteudo.buffer.slice(conteudo.byteOffset, conteudo.byteOffset + conteudo.byteLength);
        },
      },
      error: null,
    };
  }

  async remove(caminhos: string[]) {
    if (this.falhaForcada?.operacao === "remove") {
      return { error: { message: this.falhaForcada.mensagem } };
    }
    for (const caminho of caminhos) {
      this.arquivos.delete(caminho);
    }
    return { error: null };
  }

  existe(caminho: string): boolean {
    return this.arquivos.has(caminho);
  }
}

test("ArmazenamentoCertificadosSupabase - salvar/ler preservam o conteudo binario original", async () => {
  const bucket = new BucketFicticio();
  const adaptador = new ArmazenamentoCertificadosSupabase(bucket);
  const caminho = construirCaminhoPfx("11111111-1111-1111-1111-111111111111");
  const conteudo = Buffer.from("conteudo-pfx-cifrado-ficticio", "utf8");

  await adaptador.salvar(caminho, conteudo);
  const lido = await adaptador.ler(caminho);

  assert.ok(lido.equals(conteudo));
});

test("ArmazenamentoCertificadosSupabase - ler um caminho inexistente lanca ArquivoNaoEncontradoError", async () => {
  const adaptador = new ArmazenamentoCertificadosSupabase(new BucketFicticio());
  await assert.rejects(
    adaptador.ler(construirCaminhoPfx("caminho-nunca-salvo")),
    ArquivoNaoEncontradoError,
  );
});

test("ArmazenamentoCertificadosSupabase - remover um arquivo impede leituras subsequentes", async () => {
  const bucket = new BucketFicticio();
  const adaptador = new ArmazenamentoCertificadosSupabase(bucket);
  const caminho = construirCaminhoPfx("22222222-2222-2222-2222-222222222222");
  await adaptador.salvar(caminho, Buffer.from("x"));

  await adaptador.remover(caminho);

  assert.equal(bucket.existe(caminho), false);
  await assert.rejects(adaptador.ler(caminho), ArquivoNaoEncontradoError);
});

test("ArmazenamentoCertificadosSupabase - falha de upload (nao relacionada a 'ja existe') lanca FalhaArmazenamentoSupabaseError", async () => {
  const bucket = new BucketFicticio();
  bucket.falhaForcada = { operacao: "upload", mensagem: "The resource was not authorized" };
  const adaptador = new ArmazenamentoCertificadosSupabase(bucket);

  await assert.rejects(
    adaptador.salvar(construirCaminhoPfx("33333333-3333-3333-3333-333333333333"), Buffer.from("x")),
    FalhaArmazenamentoSupabaseError,
  );
});

test("ArmazenamentoCertificadosSupabase - upsert:false: salvar duas vezes no mesmo caminho falha (nunca sobrescreve silenciosamente)", async () => {
  const bucket = new BucketFicticio();
  const adaptador = new ArmazenamentoCertificadosSupabase(bucket);
  const caminho = construirCaminhoPfx("44444444-4444-4444-4444-444444444444");

  await adaptador.salvar(caminho, Buffer.from("primeira-gravacao"));
  await assert.rejects(adaptador.salvar(caminho, Buffer.from("segunda-gravacao")), FalhaArmazenamentoSupabaseError);

  const aindaOriginal = await adaptador.ler(caminho);
  assert.equal(aindaOriginal.toString("utf8"), "primeira-gravacao");
});

test("ArmazenamentoCertificadosSupabase - falha de download generica (nao 'not found') lanca FalhaArmazenamentoSupabaseError, nao ArquivoNaoEncontradoError", async () => {
  const bucket = new BucketFicticio();
  bucket.falhaForcada = { operacao: "download", mensagem: "Service unavailable" };
  const adaptador = new ArmazenamentoCertificadosSupabase(bucket);

  await assert.rejects(
    adaptador.ler(construirCaminhoPfx("55555555-5555-5555-5555-555555555555")),
    FalhaArmazenamentoSupabaseError,
  );
});

test("ArmazenamentoCertificadosSupabase - falha de remove lanca FalhaArmazenamentoSupabaseError", async () => {
  const bucket = new BucketFicticio();
  const adaptador = new ArmazenamentoCertificadosSupabase(bucket);
  const caminho = construirCaminhoPfx("66666666-6666-6666-6666-666666666666");
  await adaptador.salvar(caminho, Buffer.from("x"));
  bucket.falhaForcada = { operacao: "remove", mensagem: "Service unavailable" };

  await assert.rejects(adaptador.remover(caminho), FalhaArmazenamentoSupabaseError);
});

test("ArmazenamentoCertificadosSupabase - mensagens de erro nao incluem o conteudo do PFX", async () => {
  const bucket = new BucketFicticio();
  bucket.falhaForcada = { operacao: "upload", mensagem: "Falha simulada" };
  const adaptador = new ArmazenamentoCertificadosSupabase(bucket);
  const conteudoSecreto = "bytes-do-pfx-que-nunca-podem-aparecer-em-mensagem-de-erro";

  try {
    await adaptador.salvar(construirCaminhoPfx("77777777-7777-7777-7777-777777777777"), Buffer.from(conteudoSecreto));
    assert.fail("deveria ter lancado FalhaArmazenamentoSupabaseError");
  } catch (erro) {
    assert.ok(!(erro as Error).message.includes(conteudoSecreto));
  }
});
