/**
 * Guarda de isolamento do ambiente de simulacao (Etapa 5.5, condicao 5 da
 * autorizacao: "nao confiar apenas em variaveis de ambiente ou controles de
 * interface - a protecao deve existir no proprio codigo da aplicacao").
 *
 * Duas camadas de protecao, nao uma so:
 *
 * 1) ESTRUTURAL: nenhum arquivo desta aplicacao importa @supabase/supabase-js,
 *    nenhum le uma DATABASE_URL/connection string real, nenhum importa um
 *    provider de autorizacao diferente de MockFiscalAuthorizationProvider (o
 *    unico que existe no codigo-fonte desta etapa). Nao e possivel "selecionar"
 *    producao/homologacao/outro provider porque o codigo para isso nao existe
 *    - nao e uma omissao de configuracao, e a ausencia do proprio codigo.
 *
 * 2) EXPLICITA (esta funcao): verificada toda vez que a aplicacao inicia.
 */
export const AMBIENTE_PERMITIDO = "simulacao" as const;

export class AmbienteIncompativelError extends Error {
  constructor(valorEncontrado: string) {
    super(
      `Ambiente incompativel: MOTOR_FISCAL_AMBIENTE="${valorEncontrado}". ` +
        `Esta aplicacao (Etapa 5.5) so pode iniciar em modo "simulacao". ` +
        `Nao existe, no codigo desta etapa, nenhum caminho para homologacao ` +
        `ou producao - inicializacao recusada.`,
    );
    this.name = "AmbienteIncompativelError";
  }
}

/** Lanca AmbienteIncompativelError se a variavel de ambiente nao for exatamente "simulacao". */
export function verificarAmbienteOuFalhar(): void {
  const valor = process.env.MOTOR_FISCAL_AMBIENTE ?? AMBIENTE_PERMITIDO;
  if (valor !== AMBIENTE_PERMITIDO) {
    throw new AmbienteIncompativelError(valor);
  }
}
