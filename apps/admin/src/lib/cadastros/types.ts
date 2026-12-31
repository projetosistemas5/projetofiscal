/**
 * Dominio de cadastros (Etapa 2 do painel administrativo): Empresa e
 * Estabelecimento. Pensado para, no futuro, ser preenchido por uma API real
 * (apps/fiscal-api) em vez da camada local (ver src/lib/cadastros/storage.ts)
 * - por isso os tipos aqui nunca dependem de localStorage nem de nenhum
 * detalhe de implementacao da persistencia atual.
 *
 * Situacao de divergencia conhecida com o backend real (nao resolvida nesta
 * etapa, que nao altera packages/database): no schema simulado do motor
 * fiscal, `empresas.cnpj_raiz` tem so os 8 digitos raiz (uma empresa nao tem
 * "seu proprio" CNPJ completo - cada estabelecimento tem o seu, com a mesma
 * raiz) e `regime_tributario` pertence a EMPRESA, nao ao estabelecimento.
 * Esta etapa segue literalmente os campos pedidos (CNPJ completo na empresa;
 * regime tributario no estabelecimento) por ser uma camada administrativa
 * ainda desconectada do backend - a reconciliacao do modelo fica para quando
 * a integracao real for implementada.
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

export type EmpresaFormValues = Omit<Empresa, "id" | "criadoEm" | "atualizadoEm">;

/** Hoje so NFC-e (modelo 65) existe no motor fiscal - union pensada para permitir outros modelos no futuro. */
export type ModeloFiscal = "65";

export type AmbienteFiscalConfig = "homologacao" | "producao";

export type RegimeTributario = "simples_nacional" | "simples_nacional_sublimite" | "regime_normal";

export interface Estabelecimento {
  id: string;
  empresaId: string;
  /** Somente digitos (14). */
  cnpj: string;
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
