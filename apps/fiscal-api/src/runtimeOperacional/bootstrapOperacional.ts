/**
 * Orquestra a inicializacao do runtime OPERACIONAL (Etapa 4.1): valida toda a configuracao,
 * depois constroi PostgreSQL e Supabase Storage como responsabilidades INDEPENDENTES (cada
 * uma com sua propria inicializacao e tratamento de falha), e so entao devolve as
 * dependencias prontas para os servicos ja existentes (certificados.ts, csc.ts,
 * configuracaoFiscal.ts) - que continuam recebendo `db`/`armazenamento`/`provedorKek` por
 * injecao de dependencia, exatamente como ja faziam (Etapa 3), sem nenhuma mudanca de
 * interface.
 *
 * Ordem deliberada (evita estado parcialmente inicializado):
 *   1. Validar toda a configuracao (`configuracaoOperacional.ts`) - nenhum recurso aberto ainda.
 *   2. Construir o provedor de KEK (`@motor-fiscal/fiscal-core`) - puro, so le/decodifica env vars.
 *   3. Abrir o pool PostgreSQL e confirmar que a conexao REALMENTE funciona (`SELECT 1`).
 *   4. Construir o client/adaptador de Supabase Storage.
 * Se o passo 4 (ou a confirmacao do passo 3) falhar, o pool aberto no passo 3 e fechado antes
 * de propagar o erro - nunca fica um pool aberto "orfao" de um bootstrap que nao terminou.
 */
import type { PgLike } from "@motor-fiscal/database";
import { criarPoolOperacional, encerrarPoolOperacional } from "@motor-fiscal/database/dist/operacional/conexaoOperacional.js";
import { criarProvedorKekDeVariaveisDeAmbiente, type ProvedorKek } from "@motor-fiscal/fiscal-core";
import type { ArmazenamentoCertificados } from "../servicos/armazenamentoCertificados.js";
import { criarProvedorOtpHmacDeVariaveisDeAmbiente, type ProvedorOtpHmac } from "../seguranca/otpHmac.js";
import { criarEnviadorDeEmailSimulado, type EnviadorDeEmail } from "../servicos/emailPortal.js";
import { carregarConfiguracaoOperacional } from "./configuracaoOperacional.js";
import { criarArmazenamentoCertificadosOperacional, type FabricaClienteSupabase } from "./storageSupabaseOperacional.js";

export interface DependenciasOperacionais {
  db: PgLike;
  armazenamentoCertificados: ArmazenamentoCertificados;
  provedorKek: ProvedorKek;
  /** Segredo HMAC (pepper) do codigo OTP do portal (Etapa 4.3.1) - ver seguranca/otpHmac.ts. */
  provedorOtpHmac: ProvedorOtpHmac;
  /**
   * Envio de e-mail do portal (Etapa 4.3.1). Ate que um provedor real seja contratado e
   * autorizado, o runtime operacional usa EXCLUSIVAMENTE a implementacao simulada (ver
   * servicos/emailPortal.ts) - nenhum e-mail real e enviado por este backend ainda.
   */
  enviadorEmail: EnviadorDeEmail;
  /** URL base do portal de configuracao fiscal (Etapa 4.2) - ver configuracaoOperacional.ts. */
  portalBaseUrl: string;
  /** Origens autorizadas a chamar /portal/* com credenciais (Etapa 4.3.1) - ver configuracaoOperacional.ts. */
  portalCorsOrigensPermitidas: string[];
  /** Encerra o pool PostgreSQL - chamar no shutdown do processo operacional. */
  encerrar(): Promise<void>;
}

export interface OpcoesBootstrapOperacional {
  env?: NodeJS.ProcessEnv;
  /** Injetavel em teste - evita depender de rede/credenciais reais de Supabase Storage. */
  fabricaClienteSupabase?: FabricaClienteSupabase;
  /** Injetavel em teste - evita depender de um Postgres real acessivel pela rede. */
  fabricaPool?: (databaseUrl: string) => PgLike;
}

export async function bootstrapOperacional(
  opcoes: OpcoesBootstrapOperacional = {},
): Promise<DependenciasOperacionais> {
  const env = opcoes.env ?? process.env;

  // 1-2. Validacoes puras - nenhum recurso aberto ainda.
  const config = carregarConfiguracaoOperacional(env);
  const provedorKek = criarProvedorKekDeVariaveisDeAmbiente(env);
  const provedorOtpHmac = criarProvedorOtpHmacDeVariaveisDeAmbiente(env);
  // Nenhum provedor real de e-mail foi contratado/autorizado nesta etapa - simulado ate entao
  // (nenhum e-mail real sai deste processo). Avisado explicitamente no log de indexOperacional.ts.
  const enviadorEmail = criarEnviadorDeEmailSimulado();

  // 3. PostgreSQL - aberto e confirmado ANTES do Storage.
  const criarPool = opcoes.fabricaPool ?? ((databaseUrl: string) => criarPoolOperacional(databaseUrl));
  const db = criarPool(config.databaseUrl);

  try {
    await db.query("SELECT 1");
  } catch (erro) {
    await encerrarPoolOperacional(db).catch(() => undefined);
    throw erro;
  }

  // 4. Supabase Storage - se falhar aqui, o pool ja aberto no passo 3 e fechado.
  let armazenamentoCertificados: ArmazenamentoCertificados;
  try {
    armazenamentoCertificados = criarArmazenamentoCertificadosOperacional(config, opcoes.fabricaClienteSupabase);
  } catch (erro) {
    await encerrarPoolOperacional(db).catch(() => undefined);
    throw erro;
  }

  return {
    db,
    armazenamentoCertificados,
    provedorKek,
    provedorOtpHmac,
    enviadorEmail,
    portalBaseUrl: config.portalBaseUrl,
    portalCorsOrigensPermitidas: config.portalCorsOrigensPermitidas,
    encerrar: () => encerrarPoolOperacional(db),
  };
}
