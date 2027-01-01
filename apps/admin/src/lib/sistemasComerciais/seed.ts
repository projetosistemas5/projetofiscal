import type { AutorizacaoEstabelecimento, CredencialAcesso, SistemaComercial } from "./types";

/**
 * Dados FICTICIOS de demonstracao (Etapa 4). Cobertura deliberada:
 * - sistema-demo-1: ativo, integracao ativa, 2 estabelecimentos autorizados
 *   (mesmo grupo MG), 1 credencial ativa.
 * - sistema-demo-2: ativo, integracao ainda PENDENTE (sem URL, sem
 *   credenciais) - mostra o fluxo "cadastrado mas nao integrado".
 * - sistema-demo-3: INATIVO, sem nenhum estabelecimento autorizado - exercita
 *   o caso de borda de "autorizar estabelecimentos" sem nenhuma autorizacao
 *   ativa; tambem cobre credencial revogada e credencial expirada.
 *
 * REESTRUTURACAO ARQUITETURAL: `permissoes` agora usa os nomes do catalogo
 * canonico (src/lib/permissoes/operacoes.ts) - nao ha mais `empresaId` aqui,
 * a autorizacao real e por estabelecimento (ver AUTORIZACOES_SEED abaixo).
 */
export const SISTEMAS_COMERCIAIS_SEED: SistemaComercial[] = [
  {
    id: "sistema-demo-1",
    nome: "ERP Perfumaria Essência",
    identificadorInterno: "erp-perfumaria-essencia",
    descricao: "Sistema de gestão comercial da rede de perfumaria e cosméticos (demonstração).",
    situacao: "ativo",
    ambientePermitido: "homologacao",
    observacoes: "Primeiro sistema comercial de demonstração - cobre o fluxo completo de integração.",
    urlBaseApi: "https://api.erp-perfumaria-essencia.exemplo",
    situacaoIntegracao: "ativa",
    ultimaAtividadeEm: "2025-12-20T14:32:00.000Z",
    permissoes: ["emitir_nfce", "consultar_documentos_fiscais", "consultar_situacao_emissao"],
    criadoEm: "2025-05-10T09:00:00.000Z",
    atualizadoEm: "2025-12-20T14:32:00.000Z",
  },
  {
    id: "sistema-demo-2",
    nome: "PDV Varejo Exemplo",
    identificadorInterno: "pdv-varejo-exemplo",
    descricao: "Frente de caixa (PDV) do Varejo Exemplo - integração ainda em preparação.",
    situacao: "ativo",
    ambientePermitido: "ambos",
    observacoes: "",
    situacaoIntegracao: "pendente",
    ultimaAtividadeEm: null,
    permissoes: ["emitir_nfce"],
    criadoEm: "2025-09-01T11:00:00.000Z",
    atualizadoEm: "2025-09-01T11:00:00.000Z",
  },
  {
    id: "sistema-demo-3",
    nome: "Sistema Legado Descontinuado",
    identificadorInterno: "sistema-legado-descontinuado",
    descricao: "Integração antiga, mantida só para consulta histórica.",
    situacao: "inativo",
    ambientePermitido: "homologacao",
    observacoes: "Descontinuado - mantido apenas para consulta de credenciais antigas.",
    situacaoIntegracao: "inativa",
    ultimaAtividadeEm: "2025-06-01T08:00:00.000Z",
    permissoes: [],
    criadoEm: "2025-01-05T10:00:00.000Z",
    atualizadoEm: "2025-06-02T09:00:00.000Z",
  },
];

export const AUTORIZACOES_SEED: AutorizacaoEstabelecimento[] = [
  {
    id: "autorizacao-demo-1",
    sistemaComercialId: "sistema-demo-1",
    estabelecimentoId: "estab-demo-1",
    situacao: "autorizado",
    autorizadoEm: "2025-05-10T09:10:00.000Z",
    revogadoEm: null,
  },
  {
    id: "autorizacao-demo-2",
    sistemaComercialId: "sistema-demo-1",
    estabelecimentoId: "estab-demo-2",
    situacao: "autorizado",
    autorizadoEm: "2025-05-12T10:00:00.000Z",
    revogadoEm: null,
  },
  {
    id: "autorizacao-demo-3",
    sistemaComercialId: "sistema-demo-2",
    estabelecimentoId: "estab-demo-3",
    situacao: "autorizado",
    autorizadoEm: "2025-09-01T11:05:00.000Z",
    revogadoEm: null,
  },
];

export const CREDENCIAIS_SEED: CredencialAcesso[] = [
  {
    id: "credencial-demo-1",
    sistemaComercialId: "sistema-demo-1",
    identificacao: "Chave de homologação — produção interna",
    ambiente: "homologacao",
    valorMascarado: "dem_a1b2••••f9e0",
    criadoEm: "2025-05-10T09:15:00.000Z",
    expiraEm: null,
    revogadaEm: null,
  },
  {
    id: "credencial-demo-2",
    sistemaComercialId: "sistema-demo-3",
    identificacao: "Chave antiga — revogada na descontinuação",
    ambiente: "homologacao",
    valorMascarado: "dem_7c3d••••1a2b",
    criadoEm: "2025-01-05T10:10:00.000Z",
    expiraEm: null,
    revogadaEm: "2025-06-02T09:00:00.000Z",
  },
  {
    id: "credencial-demo-3",
    sistemaComercialId: "sistema-demo-3",
    identificacao: "Chave de teste — expirada",
    ambiente: "homologacao",
    valorMascarado: "dem_5e6f••••44aa",
    criadoEm: "2025-01-05T10:12:00.000Z",
    expiraEm: "2025-03-01T00:00:00.000Z",
    revogadaEm: null,
  },
];
