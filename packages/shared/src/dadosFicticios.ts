/**
 * Dados FICTICIOS para testes locais do Motor Fiscal (Etapa E, etapas 1-5 do PLANO_DE_EXECUCAO.md).
 * Nunca usar dados reais de cliente aqui. Nunca usar para transmissao real.
 */
import { z } from "zod";

export const ItemFicticioSchema = z.object({
  cProd: z.string(),
  xProd: z.string(),
  NCM: z.string().length(8),
  CFOP: z.string().length(4),
  uCom: z.string(),
  qCom: z.number().positive(),
  vUnCom: z.number().positive(),
  vProd: z.number().positive(),
  origem: z.enum(["0", "1", "2", "3", "4", "5", "6", "7", "8"]),
  /** CST do ICMS (nao CSOSN) - emitente ficticio e CRT=3 (Regime Normal, ver EmitenteFicticioSchema). */
  cst: z.string().length(2),
  pIcms: z.number().min(0).max(100),
});
export type ItemFicticio = z.infer<typeof ItemFicticioSchema>;

export const EmitenteFicticioSchema = z.object({
  cnpj: z.string().length(14),
  xNome: z.string(),
  ie: z.string(),
  crt: z.enum(["1", "2", "3"]),
  endereco: z.object({
    xLgr: z.string(),
    nro: z.string(),
    xBairro: z.string(),
    cMun: z.string().length(7),
    xMun: z.string(),
    uf: z.literal("MG"),
    cep: z.string().length(8),
  }),
});
export type EmitenteFicticio = z.infer<typeof EmitenteFicticioSchema>;

export const NFCeFicticiaSchema = z.object({
  emitente: EmitenteFicticioSchema,
  itens: z.array(ItemFicticioSchema).min(1),
  serie: z.number().int().positive(),
  numero: z.number().int().positive(),
  ambiente: z.literal("homologacao"),
});
export type NFCeFicticia = z.infer<typeof NFCeFicticiaSchema>;

/** Exemplo de dados ficticios de emitente - NUNCA um CNPJ/IE real de cliente. */
export const emitenteExemplo: EmitenteFicticio = {
  cnpj: "11111111000191", // CNPJ ficticio valido estruturalmente (apenas para teste local)
  xNome: "EMPRESA FICTICIA DE TESTES LTDA",
  ie: "0011111110011",
  crt: "3",
  endereco: {
    xLgr: "RUA DE TESTE",
    nro: "100",
    xBairro: "CENTRO",
    cMun: "3106200", // codigo IBGE de Belo Horizonte/MG, usado so como referencia de formato
    xMun: "BELO HORIZONTE",
    uf: "MG",
    cep: "30130000",
  },
};

/** Exemplo de item ficticio. */
export const itemExemplo: ItemFicticio = {
  cProd: "0001",
  xProd: "PRODUTO FICTICIO DE TESTE",
  NCM: "61091000",
  CFOP: "5102",
  uCom: "UN",
  qCom: 2,
  vUnCom: 10.5,
  vProd: 21.0,
  origem: "0",
  cst: "00",
  pIcms: 18,
};

export const nfceExemplo: NFCeFicticia = {
  emitente: emitenteExemplo,
  itens: [itemExemplo],
  serie: 1,
  numero: 1,
  ambiente: "homologacao",
};
