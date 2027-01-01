import type { Empresa } from "@/lib/cadastros/types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { EMPRESAS_SEED } from "@/lib/cadastros/seed";

const CHAVE = "motor-fiscal:admin:empresas:v1";

/**
 * LEGADO - sem tela de cadastro (ver nota em cadastros/types.ts). So leitura:
 * usado pelas fixtures de documentosFiscais (Etapa 5) e pela migracao local
 * de estabelecimentos salvos no formato anterior a reestruturacao
 * arquitetural (ver estabelecimentosService.ts).
 */
function carregar(): Empresa[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, EMPRESAS_SEED);
    return EMPRESAS_SEED;
  }
  return lerLista<Empresa>(CHAVE);
}

export function listarEmpresas(): Empresa[] {
  return carregar();
}

export function buscarEmpresaPorId(id: string): Empresa | null {
  return carregar().find((e) => e.id === id) ?? null;
}
