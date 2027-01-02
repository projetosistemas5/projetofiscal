/**
 * Conexao PostgreSQL REAL para o runtime OPERACIONAL (Etapa 4.1). Modulo independente de
 * postgresReal/conexaoTeste.ts, que permanece EXCLUSIVO de teste e trancado em
 * localhost/banco "motor_fiscal_testes" - reutiliza-lo aqui enfraqueceria aquela trava (ela
 * teria que passar a aceitar hosts remotos). Este arquivo nunca importa conexaoTeste.ts nem
 * migrationsReais.ts.
 *
 * TLS "verify-full" (achado empirico desta etapa, nao apenas suposicao): a biblioteca `pg`,
 * quando recebe `connectionString` e `ssl` juntos, PODE DESCARTAR silenciosamente o `ssl`
 * explicito se a connection string contiver parametros sslmode/sslcert/sslkey/sslrootcert.
 * Confirmado lendo pg/lib/connection-parameters.js: `config = Object.assign({}, config,
 * parse(connectionString))` - o resultado do parse da STRING sempre vence sobre o `ssl`
 * explicito quando a string contem esses parametros. Testado neste projeto com
 * `node -e` contra a biblioteca `pg` instalada:
 *   - sem sslmode na URL: nosso `ssl` explicito sobrevive intacto.
 *   - com `sslmode=require` na URL: nosso `ssl` explicito e reduzido a `{}` (perde o
 *     `servername` que forca a checagem de identidade do host).
 *   - com `sslmode=disable` na URL: nosso `ssl` explicito e descartado para `false` - TLS
 *     DESLIGADO por completo, apesar do `rejectUnauthorized: true` que tinhamos configurado.
 * Por isso este modulo REJEITA (nunca ignora silenciosamente) qualquer parametro de SSL/TLS
 * (sslmode e afins) na connection string recebida, e controla TLS exclusivamente pelo objeto
 * `ssl` construido
 * aqui em codigo - que so sobrevive ao merge do `pg` porque a string nunca contem esses
 * parametros.
 *
 * Equivalente a `sslmode=verify-full`: `rejectUnauthorized: true` (valida a cadeia contra as
 * CAs confiaveis do Node, ou contra uma `ca` customizada se fornecida) + `servername`
 * explicito (forca o `checkServerIdentity` PADRAO do Node, NUNCA sobrescrito aqui, a validar
 * que o certificado apresentado pertence ao host de destino - exatamente a verificacao de
 * identidade que "verify-full" exige alem da verificacao de cadeia). Nunca fornecer uma
 * funcao `checkServerIdentity` customizada neste modulo: e exatamente esse tipo de
 * sobrescrita que alguns sslmodes legados usam para DESATIVAR a checagem de identidade (visto
 * em pg-connection-string/index.js, que faz `checkServerIdentity = function () {}` para
 * alguns modos).
 */
import { Pool } from "pg";
import type { PgLike } from "../simulacao/db.js";

const PARAMETROS_SSL_PROIBIDOS = [
  "sslmode",
  "ssl",
  "sslcert",
  "sslkey",
  "sslrootcert",
  "sslnegotiation",
  "uselibpqcompat",
];

export class ConexaoOperacionalInvalidaError extends Error {
  constructor(motivo: string) {
    super(`Configuracao de conexao PostgreSQL operacional invalida: ${motivo}`);
    this.name = "ConexaoOperacionalInvalidaError";
  }
}

/** Nunca loga a connection string inteira (pode conter senha) - so host/porta/banco. */
function descreverDestinoSemCredenciais(url: URL): string {
  return `${url.hostname}:${url.port || "5432"}/${url.pathname.replace(/^\//, "")}`;
}

export interface OpcoesConexaoOperacional {
  /** PEM da CA customizada (conteudo, nao caminho de arquivo) - opcional; default usa as CAs confiaveis do Node. */
  caPersonalizada?: string;
  maxConexoes?: number;
  timeoutConexaoMs?: number;
  timeoutOciosoMs?: number;
  /** statement_timeout do Postgres, em ms - protege contra consultas presas indefinidamente. */
  timeoutComandoMs?: number;
}

function validarUrl(connectionString: string): URL {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new ConexaoOperacionalInvalidaError("a string de conexao nao e uma URL valida.");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new ConexaoOperacionalInvalidaError(
      `esquema "${url.protocol}" nao suportado - use postgres:// ou postgresql://.`,
    );
  }

  if (!url.hostname) {
    throw new ConexaoOperacionalInvalidaError("a URL nao contem um host.");
  }

  const parametrosEncontrados = PARAMETROS_SSL_PROIBIDOS.filter((parametro) => url.searchParams.has(parametro));
  if (parametrosEncontrados.length > 0) {
    throw new ConexaoOperacionalInvalidaError(
      `a connection string nao pode conter parametros de SSL (${parametrosEncontrados.join(", ")}) - ` +
        `este modulo exige TLS com validacao completa (equivalente a sslmode=verify-full) e o ` +
        `controla exclusivamente via codigo, nunca via query string (a biblioteca 'pg' pode ` +
        `descartar silenciosamente uma configuracao de TLS explicita quando esses parametros ` +
        `estao presentes na URL - ver comentario no topo deste arquivo). Remova-os da URL.`,
    );
  }

  return url;
}

/**
 * Monta as opcoes completas do `Pool` (incluindo o objeto `ssl`), SEM construir o Pool -
 * extraido para ser testavel diretamente (confirmar o objeto `ssl` resultante) sem precisar
 * inspecionar o estado interno de uma instancia de `Pool`/`Client` do `pg`.
 */
export function construirOpcoesPoolOperacional(connectionString: string, opcoes: OpcoesConexaoOperacional = {}) {
  const url = validarUrl(connectionString);

  return {
    connectionString,
    ssl: {
      rejectUnauthorized: true,
      servername: url.hostname,
      minVersion: "TLSv1.2" as const,
      ...(opcoes.caPersonalizada ? { ca: opcoes.caPersonalizada } : {}),
    },
    max: opcoes.maxConexoes ?? 10,
    connectionTimeoutMillis: opcoes.timeoutConexaoMs ?? 10_000,
    idleTimeoutMillis: opcoes.timeoutOciosoMs ?? 30_000,
    statement_timeout: opcoes.timeoutComandoMs ?? 30_000,
  };
}

/** Cria o pool de conexoes PostgreSQL real do runtime operacional, com TLS verify-full. */
export function criarPoolOperacional(connectionString: string, opcoes: OpcoesConexaoOperacional = {}): PgLike {
  const opcoesPool = construirOpcoesPoolOperacional(connectionString, opcoes);
  const pool = new Pool(opcoesPool);

  pool.on("error", (erro: Error) => {
    // Erro assincrono de uma conexao ociosa do pool (ex.: rede caiu) - nunca derruba o
    // processo nem loga credenciais; quem usa o pool ve a falha no proximo query().
    const url = new URL(connectionString);
    console.error(
      `[conexaoOperacional] erro assincrono no pool (destino: ${descreverDestinoSemCredenciais(url)}): ${erro.message}`,
    );
  });

  return pool as unknown as PgLike;
}

export async function encerrarPoolOperacional(pool: PgLike): Promise<void> {
  await (pool as unknown as Pool).end();
}
