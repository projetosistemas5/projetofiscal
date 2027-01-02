/**
 * Testes de storageSupabaseOperacional.ts (Etapa 4.1) - sempre com um factory de
 * createClient FALSO (injetado), nunca credenciais ou rede reais.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  criarArmazenamentoCertificadosOperacional,
  FalhaInicializacaoStorageError,
} from "../runtimeOperacional/storageSupabaseOperacional.js";
import type { ConfiguracaoOperacional } from "../runtimeOperacional/configuracaoOperacional.js";
import type { SupabaseClient } from "@supabase/supabase-js";

const CONFIG: ConfiguracaoOperacional = {
  databaseUrl: "postgres://usuario:senha@db.exemplo.com:5432/postgres",
  supabaseUrl: "https://exemplo.supabase.co",
  supabaseServiceRoleKey: "chave-ficticia",
  bucketCertificados: "bucket-de-teste",
  portalBaseUrl: "https://portal.exemplo.com",
  portalCorsOrigensPermitidas: ["https://portal.exemplo.com"],
};

class BucketFalso {
  public readonly uploads: Array<{ caminho: string; dados: unknown }> = [];
  private readonly arquivos = new Map<string, Buffer>();

  async upload(caminho: string, dados: Buffer) {
    this.uploads.push({ caminho, dados });
    this.arquivos.set(caminho, dados);
    return { data: { id: "id", path: caminho, fullPath: caminho }, error: null };
  }

  async download(caminho: string) {
    const conteudo = this.arquivos.get(caminho);
    if (!conteudo) return { data: null, error: { message: "Object not found" } };
    return { data: { arrayBuffer: async () => conteudo.buffer.slice(conteudo.byteOffset, conteudo.byteOffset + conteudo.byteLength) }, error: null };
  }

  async remove(caminhos: string[]) {
    for (const caminho of caminhos) this.arquivos.delete(caminho);
    return { data: [], error: null };
  }
}

function criarClienteFalso(bucketsCriados: string[], bucketFalso: BucketFalso): (url: string, chave: string) => SupabaseClient {
  return (_url, _chave) =>
    ({
      storage: {
        from(bucket: string) {
          bucketsCriados.push(bucket);
          return bucketFalso;
        },
      },
    }) as unknown as SupabaseClient;
}

test("criarArmazenamentoCertificadosOperacional chama client.storage.from() com o bucket configurado", () => {
  const bucketsCriados: string[] = [];
  criarArmazenamentoCertificadosOperacional(CONFIG, criarClienteFalso(bucketsCriados, new BucketFalso()));
  assert.deepEqual(bucketsCriados, ["bucket-de-teste"]);
});

test("o adaptador resultante salva/le/remove atraves do bucket FALSO injetado (prova de que esta ligado ao cliente certo)", async () => {
  const bucketFalso = new BucketFalso();
  const armazenamento = criarArmazenamentoCertificadosOperacional(CONFIG, criarClienteFalso([], bucketFalso));

  await armazenamento.salvar("certificados/abc.pfx.enc", Buffer.from("conteudo-cifrado-ficticio"));
  assert.equal(bucketFalso.uploads.length, 1);
  assert.equal(bucketFalso.uploads[0].caminho, "certificados/abc.pfx.enc");

  const lido = await armazenamento.ler("certificados/abc.pfx.enc");
  assert.equal(lido.toString("utf8"), "conteudo-cifrado-ficticio");

  await armazenamento.remover("certificados/abc.pfx.enc");
  await assert.rejects(armazenamento.ler("certificados/abc.pfx.enc"));
});

test("factory de createClient que lanca excecao e traduzida para FalhaInicializacaoStorageError", () => {
  const fabricaComFalha = () => {
    throw new Error("falha simulada de inicializacao do SDK");
  };
  assert.throws(
    () => criarArmazenamentoCertificadosOperacional(CONFIG, fabricaComFalha),
    FalhaInicializacaoStorageError,
  );
});
