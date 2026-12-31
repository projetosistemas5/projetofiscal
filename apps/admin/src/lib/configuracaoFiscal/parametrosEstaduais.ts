/**
 * Secao "Parametros estaduais" (Etapa 3) - preparada apenas como estrutura
 * de interface para uma futura configuracao tecnica por UF. Deliberadamente
 * NAO contem nenhum parametro tecnico ou regra tributaria real: nada disso
 * foi definido tecnicamente ainda, nem mesmo para MG (estado demonstrativo
 * inicial pedido nesta etapa), e inventar esses valores seria o tipo exato
 * de risco que o projeto proibe (ver CLAUDE.md / restricoes do projeto).
 *
 * Quando os parametros tecnicos de cada UF forem efetivamente definidos
 * (muito provavelmente no backend, nao aqui), esta estrutura pode crescer
 * sem quebrar a tela: cada entrada vira de "pendente" para os campos reais.
 */
export interface ParametrosEstaduaisUf {
  uf: string;
  definido: boolean;
  observacao: string;
}

const UFS_COM_NOTA_ESPECIFICA: Record<string, string> = {
  MG: "Estado demonstrativo inicial desta etapa - nenhum parâmetro técnico foi definido ainda.",
};

export function obterParametrosEstaduais(uf: string): ParametrosEstaduaisUf {
  return {
    uf,
    definido: false,
    observacao:
      UFS_COM_NOTA_ESPECIFICA[uf] ??
      "Parâmetros técnicos específicos desta UF ainda não foram definidos - pendente de configuração.",
  };
}
