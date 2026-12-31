import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";
import type { CredencialAcesso } from "./types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { CREDENCIAIS_SEED } from "./seed";

const CHAVE = "motor-fiscal:admin:credenciais-acesso:v1";

function carregar(): CredencialAcesso[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, CREDENCIAIS_SEED);
    return CREDENCIAIS_SEED;
  }
  return lerLista<CredencialAcesso>(CHAVE);
}

export function listarCredenciaisPorSistema(sistemaComercialId: string): CredencialAcesso[] {
  return carregar().filter((c) => c.sistemaComercialId === sistemaComercialId);
}

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `credencial-${Date.now()}`;
}

/**
 * Gera um valor FICTICIO ja mascarado - nunca existe, nem em memoria nem no
 * localStorage, uma versao "desmascarada" deste valor. Nao e uma chave
 * criptograficamente segura e NUNCA deve ser usada como tal; serve so para a
 * demonstracao visual desta etapa. A geracao real (hash, armazenamento
 * seguro, rotacao, auditoria) e responsabilidade do backend, fora do escopo
 * deste painel.
 */
function gerarValorFicticioMascarado(): string {
  const aleatorio = (
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now())
  ).replace(/-/g, "");
  return `dem_${aleatorio.slice(0, 4)}••••${aleatorio.slice(-4)}`;
}

export function gerarCredencial(
  sistemaComercialId: string,
  dados: { identificacao: string; ambiente: AmbienteFiscalConfig; expiraEm: string | null },
): CredencialAcesso {
  const credencial: CredencialAcesso = {
    id: gerarId(),
    sistemaComercialId,
    identificacao: dados.identificacao,
    ambiente: dados.ambiente,
    valorMascarado: gerarValorFicticioMascarado(),
    criadoEm: new Date().toISOString(),
    expiraEm: dados.expiraEm,
    revogadaEm: null,
  };
  salvarLista(CHAVE, [...carregar(), credencial]);
  return credencial;
}

export function revogarCredencial(id: string): CredencialAcesso | null {
  const lista = carregar();
  const indice = lista.findIndex((c) => c.id === id);
  if (indice === -1) return null;

  const atualizada: CredencialAcesso = { ...lista[indice], revogadaEm: new Date().toISOString() };
  const nova = [...lista];
  nova[indice] = atualizada;
  salvarLista(CHAVE, nova);
  return atualizada;
}

export function restaurarCredenciaisDoSistema(sistemaComercialId: string): CredencialAcesso[] {
  const semEsteSistema = carregar().filter((c) => c.sistemaComercialId !== sistemaComercialId);
  const seedDoSistema = CREDENCIAIS_SEED.filter((c) => c.sistemaComercialId === sistemaComercialId);
  salvarLista(CHAVE, [...semEsteSistema, ...seedDoSistema]);
  return seedDoSistema;
}
