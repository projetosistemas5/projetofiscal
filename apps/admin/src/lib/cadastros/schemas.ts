import { z } from "zod";
import { cnpjEhValido, somenteDigitos } from "@/lib/cadastros/validacaoCnpj";
import { cepEhValido, telefoneEhValido } from "@/lib/cadastros/mascaras";
import { SIGLAS_UF } from "@/lib/cadastros/ufs";

const enderecoSchema = z.object({
  cep: z.string().refine(cepEhValido, "CEP inválido - informe 8 dígitos."),
  logradouro: z.string().trim().min(3, "Informe o logradouro."),
  numero: z.string().trim().min(1, "Informe o número (ou \"S/N\")."),
  complemento: z.string().trim().optional(),
  bairro: z.string().trim().min(2, "Informe o bairro."),
  municipio: z.string().trim().min(2, "Informe o município."),
  uf: z.enum(SIGLAS_UF, "Selecione a UF."),
});

export const empresaSchema = z.object({
  cnpj: z.string().refine(cnpjEhValido, "CNPJ inválido - confira os dígitos."),
  razaoSocial: z.string().trim().min(3, "Informe a razão social."),
  nomeFantasia: z.string().trim().min(2, "Informe o nome fantasia."),
  inscricaoMunicipal: z.string().trim().optional(),
  email: z.email("E-mail inválido."),
  telefone: z.string().refine(telefoneEhValido, "Telefone inválido - informe DDD + número."),
  endereco: enderecoSchema,
  situacao: z.enum(["ativo", "inativo"]),
});

export type EmpresaFormInput = z.infer<typeof empresaSchema>;

export const estabelecimentoSchema = z.object({
  empresaId: z.string().min(1, "Selecione a empresa vinculada."),
  cnpj: z.string().refine(cnpjEhValido, "CNPJ inválido - confira os dígitos."),
  nomeFantasia: z.string().trim().min(2, "Informe o nome fantasia."),
  inscricaoEstadual: z.string().trim().min(1, "Informe a inscrição estadual."),
  inscricaoMunicipal: z.string().trim().optional(),
  endereco: enderecoSchema,
  modeloFiscal: z.literal("65"),
  ambiente: z.enum(["homologacao", "producao"]),
  regimeTributario: z.enum(["simples_nacional", "simples_nacional_sublimite", "regime_normal"]),
  ufEmissao: z.enum(SIGLAS_UF, "Selecione a UF de emissão."),
  situacao: z.enum(["ativo", "inativo"]),
});

export type EstabelecimentoFormInput = z.infer<typeof estabelecimentoSchema>;

/** Normaliza os campos de digitos (CNPJ/CEP/telefone) antes de persistir - a mascara e so visual, nunca armazenada. */
export function normalizarEmpresa(valores: EmpresaFormInput): EmpresaFormInput {
  return {
    ...valores,
    cnpj: somenteDigitos(valores.cnpj),
    telefone: somenteDigitos(valores.telefone),
    endereco: { ...valores.endereco, cep: somenteDigitos(valores.endereco.cep) },
  };
}

export function normalizarEstabelecimento(valores: EstabelecimentoFormInput): EstabelecimentoFormInput {
  return {
    ...valores,
    cnpj: somenteDigitos(valores.cnpj),
    endereco: { ...valores.endereco, cep: somenteDigitos(valores.endereco.cep) },
  };
}
