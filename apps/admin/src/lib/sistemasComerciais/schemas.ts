import { z } from "zod";

function urlEhValidaOuVazia(valor: string): boolean {
  if (valor.trim() === "") return true;
  try {
    new URL(valor);
    return true;
  } catch {
    return false;
  }
}

export const sistemaComercialSchema = z.object({
  nome: z.string().trim().min(3, "Informe o nome do sistema."),
  identificadorInterno: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-_]{2,39}$/, "Use apenas letras minúsculas, números, hífen ou underline (mínimo 3 caracteres)."),
  descricao: z.string().trim().optional(),
  empresaId: z.string().min(1, "Selecione a empresa responsável."),
  situacao: z.enum(["ativo", "inativo"]),
  ambientePermitido: z.enum(["homologacao", "producao", "ambos"]),
  observacoes: z.string().trim().optional(),
  urlBaseApi: z.string().trim().refine(urlEhValidaOuVazia, "Informe uma URL válida ou deixe em branco.").optional(),
});

export type SistemaComercialFormInput = z.infer<typeof sistemaComercialSchema>;

export const credencialSchema = z.object({
  identificacao: z.string().trim().min(2, "Informe uma identificação para a credencial."),
  ambiente: z.enum(["homologacao", "producao"]),
  expiraEm: z.string().trim().optional(),
});

export type CredencialFormInput = z.infer<typeof credencialSchema>;
