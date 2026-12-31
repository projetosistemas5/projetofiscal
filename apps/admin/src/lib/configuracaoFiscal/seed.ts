import type { CertificadoDigital, ConfiguracaoCsc, SerieNumeracao } from "./types";

/**
 * Dados FICTICIOS de demonstracao (Etapa 3) - cobertura deliberada dos 4
 * cenarios de "situacao da configuracao fiscal":
 * - estab-demo-1: totalmente configurado (certificado valido, CSC e serie
 *   ativos no ambiente de homologacao) -> "configurada".
 * - estab-demo-2: certificado perto do vencimento, CSC configurado, mas
 *   SEM serie cadastrada -> "incompleta".
 * - estab-demo-3: nada cadastrado -> "nao_configurada".
 * - estab-demo-4: estabelecimento inativo (ja na Etapa 2) -> "inativa"
 *   independente de qualquer cadastro, por isso nao recebe nenhum dado aqui.
 */
export const CERTIFICADOS_SEED: CertificadoDigital[] = [
  {
    estabelecimentoId: "estab-demo-1",
    nome: "Certificado A1 — Fiscal Demo MG Matriz",
    tipo: "A1",
    dataValidade: "2026-10-01",
    dataCadastro: "2025-01-20T09:00:00.000Z",
  },
  {
    estabelecimentoId: "estab-demo-2",
    nome: "Certificado A1 — Fiscal Demo MG Filial Contagem",
    tipo: "A1",
    dataValidade: "2027-01-15",
    dataCadastro: "2025-04-20T13:30:00.000Z",
  },
];

export const CSC_SEED: ConfiguracaoCsc[] = [
  {
    id: "csc-demo-1",
    estabelecimentoId: "estab-demo-1",
    ambiente: "homologacao",
    identificacao: "000001",
    tokenDemonstracao: "DEMO-TOKEN-0001-FICTICIO",
    situacao: "configurado",
    dataCadastro: "2025-01-20T09:10:00.000Z",
  },
  {
    id: "csc-demo-2",
    estabelecimentoId: "estab-demo-2",
    ambiente: "homologacao",
    identificacao: "000002",
    tokenDemonstracao: "DEMO-TOKEN-0002-FICTICIO",
    situacao: "configurado",
    dataCadastro: "2025-04-20T13:40:00.000Z",
  },
];

export const SERIES_SEED: SerieNumeracao[] = [
  {
    id: "serie-demo-1",
    estabelecimentoId: "estab-demo-1",
    ambiente: "homologacao",
    serie: "1",
    proximoNumero: 1042,
    ultimoNumeroUtilizado: 1041,
    situacao: "ativa",
  },
];
