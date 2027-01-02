/**
 * Porta (interface) de armazenamento dos blobs de PFX cifrado - Etapa 3, secao 5.
 *
 * Implementacao em memoria (`ArmazenamentoCertificadosMemoria`, usada pelos testes
 * automatizados) e implementacao real para Supabase Storage (`ArmazenamentoCertificadosSupabase`,
 * Etapa 3.1, secao 4 - ver comentario da interface `ClienteBucketStorage` abaixo para a
 * decisao de nao importar @supabase/supabase-js diretamente neste pacote). Nenhuma credencial
 * real de Supabase esta disponivel nesta sessao para validar o adaptador contra um bucket de
 * verdade - ele e testado inteiramente com mocks que satisfazem `ClienteBucketStorage`. A
 * proposta concreta de bucket/politicas/variaveis de ambiente esta no relatorio desta etapa,
 * nao aplicada a nenhum Supabase real.
 *
 * Caminho de armazenamento (requisito: "imprevisivel e sem CNPJ/nome/dado identificavel"):
 * usa exclusivamente o id (UUID aleatorio, gerado por gen_random_uuid()) do proprio registro
 * de certificado - nunca o estabelecimento_id de forma hierarquica, nunca CNPJ/razao social.
 */
export interface ArmazenamentoCertificados {
  salvar(caminho: string, conteudo: Buffer): Promise<void>;
  ler(caminho: string): Promise<Buffer>;
  remover(caminho: string): Promise<void>;
}

export class ArquivoNaoEncontradoError extends Error {
  constructor(caminho: string) {
    super(`Arquivo nao encontrado no armazenamento de certificados (caminho: ${caminho}).`);
    this.name = "ArquivoNaoEncontradoError";
  }
}

/** Caminho imprevisivel: so o UUID do certificado, nunca estabelecimento_id/CNPJ/nome. */
export function construirCaminhoPfx(certificadoId: string): string {
  return `certificados/${certificadoId}.pfx.enc`;
}

/**
 * Implementacao em memoria - uso exclusivo em testes automatizados. Expõe `existe`/`listar`
 * (alem da interface publica) para os testes de compensacao/arquivos orfaos conseguirem
 * inspecionar o estado interno sem exercitar Storage real.
 */
export class ArmazenamentoCertificadosMemoria implements ArmazenamentoCertificados {
  private readonly arquivos = new Map<string, Buffer>();

  async salvar(caminho: string, conteudo: Buffer): Promise<void> {
    this.arquivos.set(caminho, Buffer.from(conteudo));
  }

  async ler(caminho: string): Promise<Buffer> {
    const conteudo = this.arquivos.get(caminho);
    if (!conteudo) {
      throw new ArquivoNaoEncontradoError(caminho);
    }
    return Buffer.from(conteudo);
  }

  async remover(caminho: string): Promise<void> {
    this.arquivos.delete(caminho);
  }

  existe(caminho: string): boolean {
    return this.arquivos.has(caminho);
  }

  listarCaminhos(): string[] {
    return [...this.arquivos.keys()];
  }
}

/** Implementacao de teste cujo remover() sempre falha - simula indisponibilidade do Storage na compensacao. */
export class ArmazenamentoCertificadosComFalhaNaRemocao extends ArmazenamentoCertificadosMemoria {
  override async remover(): Promise<void> {
    throw new Error("Falha simulada de Storage ao tentar remover (teste de compensacao).");
  }
}

/**
 * Implementacao de teste cujo ler() sempre falha - simula indisponibilidade do Storage na
 * RECUPERACAO (Etapa 3.1, secao 5: confirmar que uma falha de download nunca provoca
 * substituicao/perda do certificado ativo ja persistido no PostgreSQL).
 */
export class ArmazenamentoCertificadosComFalhaNaLeitura extends ArmazenamentoCertificadosMemoria {
  override async ler(): Promise<Buffer> {
    throw new Error("Falha simulada de Storage ao tentar ler (teste de recuperacao).");
  }
}

export class FalhaArmazenamentoSupabaseError extends Error {
  constructor(operacao: "upload" | "download" | "remove", caminho: string, motivo: string) {
    super(`Falha ao executar ${operacao} no Supabase Storage (caminho: ${caminho}): ${motivo}`);
    this.name = "FalhaArmazenamentoSupabaseError";
  }
}

/**
 * Interface MINIMA (definida por este proprio modulo, NAO importada de @supabase/supabase-js)
 * das 3 operacoes de Storage usadas por este adaptador - estruturalmente compativel com o
 * objeto devolvido por `supabaseClient.storage.from(bucket)` do SDK real (mesmos metodos,
 * mesmo formato de retorno `{ data, error }`), mas sem depender do pacote do SDK.
 *
 * Por que isso, e nao `import { createClient } from "@supabase/supabase-js"` direto aqui:
 * apps/fiscal-api/src/ambiente.ts documenta, desde a Etapa 5.5, uma garantia ESTRUTURAL (nao
 * so de configuracao) de que nenhum arquivo desta aplicacao importa @supabase/supabase-js nem
 * tem caminho de codigo ate infraestrutura real - uma das duas camadas de protecao contra o
 * fluxo de emissao simulada alcancar, por engano, producao real (ver comentario de
 * ambiente.ts). Importar o SDK aqui quebraria essa garantia, mesmo sem uso real no caminho de
 * emissao. Por isso este adaptador so exige um objeto que SATISFACA esta interface - quem de
 * fato importa @supabase/supabase-js e constroi esse objeto sera a camada de endpoints reais
 * (explicitamente fora do escopo desta etapa), nunca este pacote. Este ponto foi identificado
 * durante a implementacao desta etapa e esta destacado no relatorio final para confirmacao do
 * usuario - nao e uma alteracao arquitetural silenciosa da garantia de ambiente.ts.
 */
export interface ClienteBucketStorage {
  upload(
    caminho: string,
    dados: Buffer,
    opcoes: { contentType: string; upsert: boolean },
  ): Promise<{ error: { message: string } | null }>;
  download(
    caminho: string,
  ): Promise<{
    data: { arrayBuffer(): Promise<ArrayBuffer | SharedArrayBuffer> } | null;
    error: { message: string } | null;
  }>;
  remove(caminhos: string[]): Promise<{ error: { message: string } | null }>;
}

const CONTENT_TYPE_PFX_CIFRADO = "application/octet-stream";

/**
 * Adaptador real de ArmazenamentoCertificados para Supabase Storage (Etapa 3.1, secao 4).
 * Bucket proposto: `certificados-fiscais` (privado - ver relatorio desta etapa para a
 * proposta de configuracao, nao aplicada a nenhum Supabase real). Caminho: o mesmo de
 * `construirCaminhoPfx` (UUID do certificado, sem CNPJ/estabelecimento/nome).
 */
export class ArmazenamentoCertificadosSupabase implements ArmazenamentoCertificados {
  constructor(private readonly bucket: ClienteBucketStorage) {}

  async salvar(caminho: string, conteudo: Buffer): Promise<void> {
    // upsert:false por seguranca: o caminho deriva de um UUID novo (gen_random_uuid(),
    // gerado em certificados.ts antes da cifragem) - uma colisao nunca deveria acontecer;
    // se acontecesse mesmo assim, falhar alto e preferivel a sobrescrever silenciosamente
    // um PFX cifrado ja existente.
    const { error } = await this.bucket.upload(caminho, conteudo, {
      contentType: CONTENT_TYPE_PFX_CIFRADO,
      upsert: false,
    });
    if (error) {
      throw new FalhaArmazenamentoSupabaseError("upload", caminho, error.message);
    }
  }

  async ler(caminho: string): Promise<Buffer> {
    const { data, error } = await this.bucket.download(caminho);
    if (error) {
      if (/not.?found/i.test(error.message)) {
        throw new ArquivoNaoEncontradoError(caminho);
      }
      throw new FalhaArmazenamentoSupabaseError("download", caminho, error.message);
    }
    if (!data) {
      throw new ArquivoNaoEncontradoError(caminho);
    }
    return Buffer.from(await data.arrayBuffer());
  }

  async remover(caminho: string): Promise<void> {
    const { error } = await this.bucket.remove([caminho]);
    if (error) {
      throw new FalhaArmazenamentoSupabaseError("remove", caminho, error.message);
    }
  }
}
