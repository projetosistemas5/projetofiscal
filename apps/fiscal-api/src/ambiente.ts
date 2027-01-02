/**
 * Guarda de consistencia dos dois runtimes desta aplicacao (Etapa 5.5, condicao 5 da
 * autorizacao original: "nao confiar apenas em variaveis de ambiente ou controles de
 * interface - a protecao deve existir no proprio codigo da aplicacao"; revisado na Etapa 4.1
 * para acomodar o runtime operacional sem enfraquecer essa garantia).
 *
 * IMPORTANTE - o que SELECIONA o runtime, e o que NAO seleciona (Etapa 4.1): quem decide se
 * este processo roda em modo simulacao ou operacional e EXCLUSIVAMENTE qual arquivo de
 * entrypoint foi executado (`node dist/index.js` vs `node dist/indexOperacional.js`) - nunca
 * uma variavel de ambiente, nunca um `if` em tempo de execucao dentro de um entrypoint
 * compartilhado. Isso evita que uma variavel mal configurada, ou um bug numa condicao,
 * abra o caminho errado. `MOTOR_FISCAL_AMBIENTE` funciona so como uma CHECAGEM DE
 * CONSISTENCIA que cada entrypoint faz sobre si mesmo (camada explicita, ver duas camadas
 * abaixo) - nunca como mecanismo de escolha. Nao confundir com `FISCAL_AMBIENTE`
 * (homologacao/producao - o ambiente FISCAL de um documento, um conceito completamente
 * diferente, nao alterado nesta etapa e ainda nao lido por nenhum codigo).
 *
 * Duas camadas de protecao para o runtime de SIMULACAO, nao uma so:
 *
 * 1) ESTRUTURAL: o grafo de imports transitivo alcancavel a partir de `index.ts` (o
 *    entrypoint de simulacao) nunca importa @supabase/supabase-js, nunca le uma
 *    DATABASE_URL/connection string real, nunca importa um provider de autorizacao
 *    diferente de MockFiscalAuthorizationProvider. So o runtime OPERACIONAL
 *    (`indexOperacional.ts` e `runtimeOperacional/`) tem esses imports - fisicamente
 *    separado, nunca importado por `index.ts` nem por nada que ele importe. Essa garantia e
 *    verificada MECANICAMENTE (nao so por convencao/comentario) por um teste que percorre o
 *    grafo de imports compilado a partir de `dist/index.js` (ver
 *    `src/test/isolamentoRuntimeSimulacao.test.ts`) e falha se `@supabase/supabase-js`
 *    aparecer em qualquer nivel.
 *
 * 2) EXPLICITA (as duas funcoes abaixo): cada entrypoint verifica, ao iniciar, que
 *    `MOTOR_FISCAL_AMBIENTE` confirma deliberadamente o runtime que ele proprio e - nunca
 *    inicia "no escuro" so porque foi o arquivo executado.
 */
export const AMBIENTE_SIMULACAO = "simulacao" as const;
export const AMBIENTE_OPERACIONAL = "operacional" as const;

export class AmbienteIncompativelError extends Error {
  constructor(valorEncontrado: string, esperado: string, motivo: string) {
    super(
      `Ambiente incompativel: MOTOR_FISCAL_AMBIENTE="${valorEncontrado}" (esperado: ` +
        `"${esperado}"). ${motivo} Inicializacao recusada.`,
    );
    this.name = "AmbienteIncompativelError";
  }
}

/**
 * Checagem do entrypoint de SIMULACAO (`index.ts`): recusa iniciar se a variavel existir e
 * for diferente de "simulacao". Comportamento inalterado desde a Etapa 5.5 - sem variavel
 * definida, assume "simulacao" (default seguro).
 */
export function verificarAmbienteOuFalhar(): void {
  const valor = process.env.MOTOR_FISCAL_AMBIENTE ?? AMBIENTE_SIMULACAO;
  if (valor !== AMBIENTE_SIMULACAO) {
    throw new AmbienteIncompativelError(
      valor,
      AMBIENTE_SIMULACAO,
      `Este e o entrypoint de simulacao (dist/index.js) - nao existe, no seu grafo de ` +
        `imports, nenhum caminho para o runtime operacional ou para a SEFAZ.`,
    );
  }
}

/**
 * Checagem do entrypoint OPERACIONAL (`indexOperacional.ts`, Etapa 4.1): recusa iniciar se a
 * variavel nao for EXATAMENTE "operacional" - diferente da simulacao, aqui a ausencia da
 * variavel tambem falha (o runtime operacional exige confirmacao explicita e deliberada,
 * nunca um default).
 */
export function verificarConsistenciaOperacionalOuFalhar(): void {
  const valor = process.env.MOTOR_FISCAL_AMBIENTE;
  if (valor !== AMBIENTE_OPERACIONAL) {
    throw new AmbienteIncompativelError(
      valor ?? "(nao definida)",
      AMBIENTE_OPERACIONAL,
      `Este e o entrypoint operacional (dist/indexOperacional.js) - exige confirmacao ` +
        `explicita via MOTOR_FISCAL_AMBIENTE=operacional antes de conectar a qualquer ` +
        `infraestrutura real.`,
    );
  }
}
