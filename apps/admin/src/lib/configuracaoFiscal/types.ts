/**
 * Configuracoes fiscais do ESTABELECIMENTO (Etapa 3 do painel administrativo):
 * certificado digital, CSC e serie/numeracao da NFC-e. Tudo aqui e dado de
 * demonstracao local (localStorage) - nenhuma comunicacao com a SEFAZ,
 * nenhum certificado/CSC real.
 *
 * Decisao deliberada de modelagem (evitar duplicacao com a Etapa 2): os
 * campos "modelo fiscal", "UF de emissao", "inscricao estadual", "regime
 * tributario" e "ambiente" ja existem em `Estabelecimento`
 * (src/lib/cadastros/types.ts) e NAO sao repetidos aqui - a secao
 * "Identificacao fiscal" desta etapa apenas os exibe a partir de la. A
 * mesma logica vale para a "situacao da configuracao fiscal": em vez de ser
 * um campo armazenado (que poderia ficar desatualizado em relacao ao
 * certificado/CSC/serie reais), ela e sempre CALCULADA em tempo real - ver
 * calcularSituacaoConfiguracaoFiscal em src/lib/configuracaoFiscal/derivacoes.ts.
 */
import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";

export type SituacaoCertificado = "nao_cadastrado" | "valido" | "proximo_vencimento" | "expirado";

/** Simulacao visual de certificado A1 - nunca um arquivo PFX/P12, senha ou chave real. */
export interface CertificadoDigital {
  estabelecimentoId: string;
  nome: string;
  tipo: "A1";
  /** ISO (yyyy-mm-dd). */
  dataValidade: string;
  dataCadastro: string;
}

export type SituacaoCsc = "configurado" | "inativo";

/**
 * Um estabelecimento pode ter uma configuracao de CSC por ambiente
 * (homologacao e producao normalmente usam identificacao/token distintos na
 * pratica) - por isso a chave logica e (estabelecimentoId, ambiente), nao so
 * estabelecimentoId.
 */
export interface ConfiguracaoCsc {
  id: string;
  estabelecimentoId: string;
  ambiente: AmbienteFiscalConfig;
  identificacao: string;
  /** Valor FICTICIO de demonstracao - nunca um CSC real. Mascarado na interface. */
  tokenDemonstracao: string;
  situacao: SituacaoCsc;
  dataCadastro: string;
}

export type SituacaoSerie = "ativa" | "inativa";

/** Mesma logica do CSC: uma serie por (estabelecimentoId, ambiente). */
export interface SerieNumeracao {
  id: string;
  estabelecimentoId: string;
  ambiente: AmbienteFiscalConfig;
  serie: string;
  proximoNumero: number;
  ultimoNumeroUtilizado: number | null;
  situacao: SituacaoSerie;
}

export type SituacaoConfiguracaoFiscal = "nao_configurada" | "incompleta" | "configurada" | "inativa";

export const LABEL_SITUACAO_CERTIFICADO: Record<SituacaoCertificado, string> = {
  nao_cadastrado: "Não cadastrado",
  valido: "Válido",
  proximo_vencimento: "Próximo do vencimento",
  expirado: "Expirado",
};

export const LABEL_SITUACAO_CSC: Record<SituacaoCsc, string> = {
  configurado: "Configurado",
  inativo: "Inativo",
};

export const LABEL_SITUACAO_SERIE: Record<SituacaoSerie, string> = {
  ativa: "Ativa",
  inativa: "Inativa",
};

export const LABEL_SITUACAO_CONFIGURACAO_FISCAL: Record<SituacaoConfiguracaoFiscal, string> = {
  nao_configurada: "Não configurada",
  incompleta: "Incompleta",
  configurada: "Configurada",
  inativa: "Inativa",
};
