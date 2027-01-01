import { z } from "zod";
import { cnpjEhValido, somenteDigitos } from "@/lib/cadastros/validacaoCnpj";
import { cepEhValido } from "@/lib/cadastros/mascaras";
import { SIGLAS_UF } from "@/lib/cadastros/ufs";
import type { EstabelecimentoFormValues } from "@/lib/cadastros/types";

const enderecoSchema = z.object({
  cep: z.string().refine(cepEhValido, "CEP inválido - informe 8 dígitos."),
  logradouro: z.string().trim().min(3, "Informe o logradouro."),
  numero: z.string().trim().min(1, "Informe o número (ou \"S/N\")."),
  complemento: z.string().trim().optional(),
  bairro: z.string().trim().min(2, "Informe o bairro."),
  municipio: z.string().trim().min(2, "Informe o município."),
  uf: z.enum(SIGLAS_UF, "Selecione a UF."),
});

export const estabelecimentoSchema = z.object({
  cnpj: z.string().refine(cnpjEhValido, "CNPJ inválido - confira os dígitos."),
  razaoSocial: z.string().trim().min(3, "Informe a razão social."),
  nomeFantasia: z.string().trim().min(2, "Informe o nome fantasia."),
  inscricaoEstadual: z.string().trim().min(1, "Informe a inscrição estadual."),
  inscricaoMunicipal: z.string().trim().optional(),
  endereco: enderecoSchema,
  modeloFiscal: z.literal("65"),
  ambiente: z.enum(["homologacao", "producao"]),
  regimeTributario: z.enum(["simples_nacional", "simples_nacional_sublimite", "regime_normal"]),
  ufEmissao: z.enum(SIGLAS_UF, "Selecione a UF de emissão."),
  situacao: z.enum(["ativo", "inativo"]),
  /** "" = nenhum grupo selecionado - convertido para null em normalizarEstabelecimento. */
  grupoEmpresarialId: z.string(),
});

export type EstabelecimentoFormInput = z.infer<typeof estabelecimentoSchema>;

export function normalizarEstabelecimento(valores: EstabelecimentoFormInput): EstabelecimentoFormValues {
  return {
    ...valores,
    cnpj: somenteDigitos(valores.cnpj),
    endereco: { ...valores.endereco, cep: somenteDigitos(valores.endereco.cep) },
    // "" (nenhum grupo selecionado no formulario) vira null - unico ponto de conversao.
    grupoEmpresarialId: valores.grupoEmpresarialId.trim() === "" ? null : valores.grupoEmpresarialId,
  };
}
