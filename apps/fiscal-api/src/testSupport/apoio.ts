/** Helper de teste: monta um banco de simulacao novo e isolado + provider + emissor ficticio. */
import { criarBancoSimulado, type PgLike } from "@motor-fiscal/database";
import { MockFiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";
import { seedEmissorFicticio, type EmissorFicticioSeed } from "../seedFicticio.js";

export interface ContextoTeste {
  db: PgLike;
  provider: MockFiscalAuthorizationProvider;
  seed: EmissorFicticioSeed;
}

export async function montarContextoTeste(): Promise<ContextoTeste> {
  const { pool } = criarBancoSimulado();
  const seed = await seedEmissorFicticio(pool);
  const provider = new MockFiscalAuthorizationProvider();
  return { db: pool, provider, seed };
}

export function emitenteFicticio() {
  return {
    cnpj: "11111111000191",
    xNome: "EMPRESA FICTICIA DE TESTES LTDA",
    ie: "0011111110011",
    crt: "3" as const,
    endereco: {
      xLgr: "RUA DE TESTE",
      nro: "100",
      xBairro: "CENTRO",
      cMun: "3106200",
      xMun: "BELO HORIZONTE",
      uf: "MG" as const,
      cep: "30130000",
    },
  };
}

export function itemFicticio() {
  return {
    cProd: "0001",
    xProd: "PRODUTO FICTICIO DE TESTE",
    NCM: "61091000",
    CFOP: "5102",
    uCom: "UN",
    qCom: 2,
    vUnCom: 10.5,
    vProd: 21.0,
    origem: "0" as const,
    cst: "00",
    pIcms: 18,
  };
}

export function montarSolicitacao(
  ctx: ContextoTeste,
  overrides: Partial<Record<string, unknown>> = {},
) {
  return {
    sistemaComercialId: ctx.seed.sistemaComercialId,
    estabelecimentoId: ctx.seed.estabelecimentoId,
    serieId: ctx.seed.serieId,
    identificadorIdempotencia: `pedido-${Math.random().toString(36).slice(2)}`,
    emitente: emitenteFicticio(),
    itens: [itemFicticio()],
    ...overrides,
  };
}
