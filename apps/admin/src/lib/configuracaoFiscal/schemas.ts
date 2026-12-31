import { z } from "zod";

function dataEhValida(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(`${valor}T00:00:00`);
  return !Number.isNaN(data.getTime());
}

export const certificadoSchema = z.object({
  nome: z.string().trim().min(3, "Informe um nome de identificação para o certificado."),
  dataValidade: z.string().refine(dataEhValida, "Informe uma data de validade válida."),
});

export type CertificadoFormInput = z.infer<typeof certificadoSchema>;

export const cscSchema = z.object({
  identificacao: z.string().trim().min(1, "Informe a identificação do CSC."),
  tokenDemonstracao: z.string().trim().min(6, "Informe um código/token (mínimo 6 caracteres) - valor fictício de demonstração."),
  situacao: z.enum(["configurado", "inativo"]),
});

export type CscFormInput = z.infer<typeof cscSchema>;

export const serieSchema = z
  .object({
    serie: z.string().trim().min(1, "Informe a série."),
    proximoNumero: z.coerce.number().int("Deve ser um número inteiro.").positive("Deve ser maior que zero."),
    ultimoNumeroUtilizado: z.coerce.number().int().nonnegative().nullable(),
    situacao: z.enum(["ativa", "inativa"]),
  })
  .refine((valores) => valores.ultimoNumeroUtilizado === null || valores.proximoNumero > valores.ultimoNumeroUtilizado, {
    message: "O próximo número deve ser maior que o último número utilizado.",
    path: ["proximoNumero"],
  });

export type SerieFormInput = z.infer<typeof serieSchema>;
