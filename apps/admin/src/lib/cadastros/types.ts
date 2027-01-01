/**
 * Dominio de cadastros do painel administrativo.
 *
 * REESTRUTURACAO ARQUITETURAL (pos-Etapa 5): `Estabelecimento` e agora a
 * entidade PRINCIPAL e INDEPENDENTE de cadastro fiscal - nao existe mais
 * cadastro separado de "Empresa" como pre-requisito. Cada estabelecimento
 * carrega seus proprios dados de identificacao (CNPJ, razao social, nome
 * fantasia, inscricoes, endereco) e fiscais (modelo, ambiente, regime,
 * serie/numeracao via Etapa 3). Matriz e filiais continuam sendo cadastros
 * DISTINTOS, cada um com seu proprio CNPJ e configuracoes fiscais proprias -
 * essa mudanca nunca elimina a separacao fiscal entre estabelecimentos.
 *
 * O tipo `Empresa` abaixo NAO e mais um cadastro do usuario (sem tela de
 * criacao/edicao, sem entrada de menu) - existe só como dado LEGADO interno,
 * usado unicamente por:
 * 1) src/lib/documentosFiscais/* (Etapa 5, fixtures de monitoramento que ja
 *    tinham seu proprio campo `empresaId` independente, sem relacao com o
 *    cadastro de Estabelecimento) - ver nota no proprio dominio;
 * 2) a migracao local de estabelecimentos salvos no formato antigo (ver
 *    migrarParaEstabelecimentoIndependente em estabelecimentosService.ts).
 * Nunca usar `Empresa`/`empresasService` para nada novo fora desses dois
 * casos.
 *
 * Titularidade tecnica (ver src/lib/gruposEmpresariais): um estabelecimento
 * SEM grupo e sua propria titular; um estabelecimento INTEGRANTE de um grupo
 * compartilha a titularidade administrativa do grupo, referenciada pela
 * controladora - nunca pelo proprio cadastro de Estabelecimento. Ver
 * src/lib/gruposEmpresariais/titularidade.ts.
 */

export type SituacaoCadastro = "ativo" | "inativo";

export interface Endereco {
  cep: string;
  logradouro: string;
  numero: string;
  complemento?: string;
  bairro: string;
  municipio: string;
  /** Sigla de 2 letras - ver src/lib/cadastros/ufs.ts. */
  uf: string;
}

/**
 * LEGADO - nao e mais um cadastro do usuario. Ver nota no topo do arquivo.
 * Mantido apenas para as fixtures de documentosFiscais (Etapa 5) e para a
 * migracao de dados salvos no formato anterior a esta reestruturacao.
 */
export interface Empresa {
  id: string;
  /** Somente digitos (14). */
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  inscricaoMunicipal?: string;
  email: string;
  /** Somente digitos (10 ou 11). */
  telefone: string;
  endereco: Endereco;
  situacao: SituacaoCadastro;
  criadoEm: string;
  atualizadoEm: string;
}

/** Hoje so NFC-e (modelo 65) existe no motor fiscal - union pensada para permitir outros modelos no futuro. */
export type ModeloFiscal = "65";

export type AmbienteFiscalConfig = "homologacao" | "producao";

export type RegimeTributario = "simples_nacional" | "simples_nacional_sublimite" | "regime_normal";

export interface Estabelecimento {
  id: string;
  /** Somente digitos (14). */
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  inscricaoEstadual: string;
  inscricaoMunicipal?: string;
  endereco: Endereco;
  modeloFiscal: ModeloFiscal;
  ambiente: AmbienteFiscalConfig;
  regimeTributario: RegimeTributario;
  /** Sigla de 2 letras - normalmente igual a endereco.uf, mas mantida separada: a UF de emissao fiscal e uma decisao administrativa, o endereco e um dado cadastral. */
  ufEmissao: string;
  situacao: SituacaoCadastro;
  /**
   * Vinculo OPCIONAL a um grupo empresarial (ver src/lib/gruposEmpresariais) -
   * no maximo um grupo por estabelecimento. Null = sem grupo (continua
   * funcionando normalmente, e sua propria titular - ver titularidade.ts).
   * O grupo e so uma estrutura administrativa/organizacional: pertencer a
   * ele nunca compartilha configuracao fiscal nem autoriza automaticamente
   * nenhum sistema comercial - ver src/lib/gruposEmpresariais.
   */
  grupoEmpresarialId: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

export type EstabelecimentoFormValues = Omit<Estabelecimento, "id" | "criadoEm" | "atualizadoEm">;

export const LABEL_REGIME_TRIBUTARIO: Record<RegimeTributario, string> = {
  simples_nacional: "Simples Nacional",
  simples_nacional_sublimite: "Simples Nacional — excesso de sublimite",
  regime_normal: "Regime Normal",
};

export const LABEL_AMBIENTE_FISCAL: Record<AmbienteFiscalConfig, string> = {
  homologacao: "Homologação",
  producao: "Produção",
};

export const LABEL_SITUACAO: Record<SituacaoCadastro, string> = {
  ativo: "Ativo",
  inativo: "Inativo",
};
