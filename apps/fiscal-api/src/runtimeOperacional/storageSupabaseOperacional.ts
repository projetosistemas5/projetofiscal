/**
 * UNICO arquivo desta aplicacao que importa @supabase/supabase-js (Etapa 4.1). A garantia de
 * isolamento da simulacao (ver ambiente.ts) depende disto: nenhum arquivo alcancavel a
 * partir de `index.ts` importa este modulo, direta ou indiretamente - verificado
 * mecanicamente por src/test/isolamentoRuntimeSimulacao.test.ts.
 *
 * service_role: usada exclusivamente aqui, no backend operacional - nunca enviada ao
 * painel/portal/frontend, nunca logada.
 *
 * Adaptacao explicita (nao cast bruto) para ClienteBucketStorage (Etapa 3.1): o metodo
 * `download()` do SDK instalado (@supabase/supabase-js 2.x / storage-js) retorna um
 * "builder" thenable (BlobDownloadBuilder), nao uma Promise literal - funciona com `await`
 * normalmente, mas por clareza e para isolar este codigo de mudancas de forma do SDK entre
 * versoes, cada metodo e envolvido explicitamente aqui (await + remapeamento do erro para
 * `{message}`), em vez de um cast de tipo que dependeria de o shape exato do SDK coincidir
 * estruturalmente com ClienteBucketStorage.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  ArmazenamentoCertificadosSupabase,
  type ClienteBucketStorage,
} from "../servicos/armazenamentoCertificados.js";
import type { ConfiguracaoOperacional } from "./configuracaoOperacional.js";

export class FalhaInicializacaoStorageError extends Error {
  constructor(motivo: string) {
    super(`Falha ao inicializar o client de Supabase Storage: ${motivo}`);
    this.name = "FalhaInicializacaoStorageError";
  }
}

type BucketSupabase = ReturnType<SupabaseClient["storage"]["from"]>;

/** Permite injetar um factory fake em teste, sem depender de rede/credenciais reais. */
export type FabricaClienteSupabase = (url: string, chave: string) => SupabaseClient;

const fabricaPadrao: FabricaClienteSupabase = (url, chave) =>
  createClient(url, chave, { auth: { persistSession: false } });

function adaptarBucket(bucket: BucketSupabase): ClienteBucketStorage {
  return {
    async upload(caminho, dados, opcoes) {
      const { error } = await bucket.upload(caminho, dados, opcoes);
      return { error: error ? { message: error.message } : null };
    },
    async download(caminho) {
      const { data, error } = await bucket.download(caminho);
      return { data, error: error ? { message: error.message } : null };
    },
    async remove(caminhos) {
      const { error } = await bucket.remove(caminhos);
      return { error: error ? { message: error.message } : null };
    },
  };
}

/**
 * Constroi o adaptador real de ArmazenamentoCertificados (Etapa 3.1) ligado ao bucket
 * configurado. Nao cria o bucket nem valida sua existencia contra a rede (Etapa 4.1 nao
 * aplica nada a um Supabase real) - isso e responsabilidade de uma etapa futura, quando
 * credenciais reais existirem.
 */
export function criarArmazenamentoCertificadosOperacional(
  config: ConfiguracaoOperacional,
  fabricaClienteSupabase: FabricaClienteSupabase = fabricaPadrao,
): ArmazenamentoCertificadosSupabase {
  let client: SupabaseClient;
  try {
    client = fabricaClienteSupabase(config.supabaseUrl, config.supabaseServiceRoleKey);
  } catch (erro) {
    throw new FalhaInicializacaoStorageError(erro instanceof Error ? erro.message : String(erro));
  }

  const bucket = client.storage.from(config.bucketCertificados);
  return new ArmazenamentoCertificadosSupabase(adaptarBucket(bucket));
}
