/**
 * Le e valida TODAS as variaveis de ambiente do runtime operacional de uma vez so, ANTES de
 * qualquer tentativa de conexao (Postgres ou Storage) - Etapa 4.1, requisito "falhas de
 * conexao nao deixam a aplicacao em estado parcialmente inicializado": uma configuracao
 * incompleta nunca chega a abrir nenhum recurso (ver bootstrapOperacional.ts, que so
 * comeca a construir pool/cliente depois desta funcao retornar com sucesso).
 *
 * As duas conexoes (PostgreSQL e Supabase Storage) tem variaveis proprias e independentes -
 * nenhuma e derivada da outra.
 *
 * Nunca loga nem inclui em mensagens de erro o VALOR de nenhuma variavel aqui validada (so o
 * NOME da variavel ausente/invalida).
 */
export class ConfiguracaoOperacionalInvalidaError extends Error {
  constructor(problemas: string[]) {
    super(`Configuracao do runtime operacional invalida: ${problemas.join("; ")}.`);
    this.name = "ConfiguracaoOperacionalInvalidaError";
  }
}

export interface ConfiguracaoOperacional {
  /** Connection string PostgreSQL real (Supabase) - nunca a mesma variavel usada em testes (TEST_DATABASE_URL). */
  databaseUrl: string;
  /** URL do projeto Supabase (https://<projeto>.supabase.co). */
  supabaseUrl: string;
  /** Chave service_role - uso exclusivo deste backend, nunca repassada ao painel/portal/frontend. */
  supabaseServiceRoleKey: string;
  /** Nome do bucket privado de certificados - default "certificados-fiscais" (Etapa 3.1/4.1). */
  bucketCertificados: string;
  /**
   * URL base do portal de configuracao fiscal (Etapa 4.2) - usada apenas para MONTAR o link
   * devolvido por POST .../configuracao/sessoes (`${portalBaseUrl}/configuracao-fiscal/{token}`).
   * O portal em si (apps/portal) nao existe ainda - exigida mesmo assim, sem valor padrao,
   * porque um link mal formado silenciosamente quebraria o unico proposito deste endpoint.
   */
  portalBaseUrl: string;
  /**
   * Lista EXATA de origens autorizadas a chamar /portal/* com credenciais (Etapa 4.3.1) - CORS
   * nunca usa "*" com credenciais. Configuravel por ambiente porque o dominio definitivo do
   * portal ainda nao foi escolhido - nunca um dominio fixado em codigo. Sem valor padrao: uma
   * lista vazia abriria (se usada sem checagem) ou fecharia completamente (se usada com
   * checagem, como aqui) o acesso de forma silenciosa - preferimos falhar a inicializacao.
   */
  portalCorsOrigensPermitidas: string[];
}

const BUCKET_CERTIFICADOS_DEFAULT = "certificados-fiscais";

export function carregarConfiguracaoOperacional(env: NodeJS.ProcessEnv = process.env): ConfiguracaoOperacional {
  const problemas: string[] = [];

  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    problemas.push("DATABASE_URL ausente (connection string PostgreSQL do Supabase)");
  }

  const supabaseUrl = env.SUPABASE_URL;
  if (!supabaseUrl) {
    problemas.push("SUPABASE_URL ausente");
  } else {
    try {
      new URL(supabaseUrl);
    } catch {
      problemas.push("SUPABASE_URL nao e uma URL valida");
    }
  }

  const supabaseServiceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseServiceRoleKey) {
    problemas.push("SUPABASE_SERVICE_ROLE_KEY ausente");
  }

  const portalBaseUrl = env.PORTAL_BASE_URL;
  if (!portalBaseUrl) {
    problemas.push("PORTAL_BASE_URL ausente (URL base do portal de configuracao fiscal)");
  } else {
    try {
      new URL(portalBaseUrl);
    } catch {
      problemas.push("PORTAL_BASE_URL nao e uma URL valida");
    }
  }

  const origensTexto = env.PORTAL_CORS_ORIGENS_PERMITIDAS;
  let portalCorsOrigensPermitidas: string[] = [];
  if (!origensTexto || origensTexto.trim().length === 0) {
    problemas.push("PORTAL_CORS_ORIGENS_PERMITIDAS ausente (lista separada por vírgula de origens autorizadas)");
  } else {
    portalCorsOrigensPermitidas = origensTexto
      .split(",")
      .map((o) => o.trim())
      .filter((o) => o.length > 0);
    if (portalCorsOrigensPermitidas.length === 0) {
      problemas.push("PORTAL_CORS_ORIGENS_PERMITIDAS vazia após remover espaços e vírgulas");
    }
    for (const origem of portalCorsOrigensPermitidas) {
      try {
        const url = new URL(origem);
        if (origem !== `${url.protocol}//${url.host}`) {
          problemas.push(`PORTAL_CORS_ORIGENS_PERMITIDAS contém uma origem com caminho/consulta: "${origem}"`);
        }
      } catch {
        problemas.push(`PORTAL_CORS_ORIGENS_PERMITIDAS contém uma origem inválida: "${origem}"`);
      }
    }
  }

  if (problemas.length > 0) {
    throw new ConfiguracaoOperacionalInvalidaError(problemas);
  }

  return {
    databaseUrl: databaseUrl!,
    supabaseUrl: supabaseUrl!,
    supabaseServiceRoleKey: supabaseServiceRoleKey!,
    bucketCertificados: env.SUPABASE_BUCKET_CERTIFICADOS || BUCKET_CERTIFICADOS_DEFAULT,
    portalBaseUrl: portalBaseUrl!,
    portalCorsOrigensPermitidas,
  };
}
