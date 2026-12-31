import type { CertificadoDigital } from "./types";
import { lerLista, salvarLista, chaveNuncaGravada } from "@/lib/cadastros/storage";
import { CERTIFICADOS_SEED } from "./seed";

const CHAVE = "motor-fiscal:admin:certificados:v1";

function carregarTodos(): CertificadoDigital[] {
  if (chaveNuncaGravada(CHAVE)) {
    salvarLista(CHAVE, CERTIFICADOS_SEED);
    return CERTIFICADOS_SEED;
  }
  return lerLista<CertificadoDigital>(CHAVE);
}

export function buscarCertificadoPorEstabelecimento(estabelecimentoId: string): CertificadoDigital | null {
  return carregarTodos().find((c) => c.estabelecimentoId === estabelecimentoId) ?? null;
}

/** "Cadastrar/substituir certificado" - sempre sobrescreve o certificado anterior do estabelecimento, se houver. */
export function salvarCertificado(
  estabelecimentoId: string,
  dados: { nome: string; dataValidade: string },
): CertificadoDigital {
  const resto = carregarTodos().filter((c) => c.estabelecimentoId !== estabelecimentoId);
  const certificado: CertificadoDigital = {
    estabelecimentoId,
    nome: dados.nome,
    tipo: "A1",
    dataValidade: dados.dataValidade,
    dataCadastro: new Date().toISOString(),
  };
  salvarLista(CHAVE, [...resto, certificado]);
  return certificado;
}

export function restaurarCertificadosDemonstracao(): CertificadoDigital[] {
  salvarLista(CHAVE, CERTIFICADOS_SEED);
  return CERTIFICADOS_SEED;
}

/**
 * Restaura so o certificado DESTE estabelecimento ao estado de seed, sem
 * afetar os demais - usado pelo botao de restaurar da propria tela de
 * configuracao fiscal (diferente do restaurar global das listagens da
 * Etapa 2, que reseta todos os registros de uma vez).
 */
export function restaurarCertificadoDoEstabelecimento(estabelecimentoId: string): CertificadoDigital | null {
  const semEsteEstabelecimento = carregarTodos().filter((c) => c.estabelecimentoId !== estabelecimentoId);
  const seedDoEstabelecimento = CERTIFICADOS_SEED.find((c) => c.estabelecimentoId === estabelecimentoId) ?? null;
  salvarLista(CHAVE, seedDoEstabelecimento ? [...semEsteEstabelecimento, seedDoEstabelecimento] : semEsteEstabelecimento);
  return seedDoEstabelecimento;
}
