import type { AutorizacaoEstabelecimento, CredencialAcesso, SistemaComercial } from "./types";

/**
 * Dados FICTICIOS de demonstracao (Etapa 4). Cobertura deliberada:
 * - sistema-demo-1: ativo, integracao ativa, 2 estabelecimentos autorizados
 *   (mesma empresa, MG), 1 credencial ativa.
 * - sistema-demo-2: ativo, integracao ainda PENDENTE (sem URL, sem
 *   credenciais) - mostra o fluxo "cadastrado mas nao integrado".
 * - sistema-demo-3: INATIVO, vinculado a uma empresa SEM nenhum
 *   estabelecimento (emp-demo-4) - exercita o caso de borda de "autorizar
 *   estabelecimentos" quando nao ha nenhum disponivel; tambem cobre credencial
 *   revogada e credencial expirada.
 */
export const SISTEMAS_COMERCIAIS_SEED: SistemaComercial[] = [
  {
    id: "sistema-demo-1",
    nome: "ERP Perfumaria Essência",
    identificadorInterno: "erp-perfumaria-essencia",
    descricao: "Sistema de gestão comercial da rede de perfumaria e cosméticos (demonstração).",
    empresaId: "emp-demo-1",
    situacao: "ativo",
    ambientePermitido: "homologacao",
    observacoes: "Primeiro sistema comercial de demonstração - cobre o fluxo completo de integração.",
    urlBaseApi: "https://api.erp-perfumaria-essencia.exemplo",
    situacaoIntegracao: "ativa",
    ultimaAtividadeEm: "2025-12-20T14:32:00.000Z",
    permissoes: ["emitir_nfce", "consultar_documentos", "consultar_situacao_documentos"],
    criadoEm: "2025-05-10T09:00:00.000Z",
    atualizadoEm: "2025-12-20T14:32:00.000Z",
  },
  {
    id: "sistema-demo-2",
    nome: "PDV Varejo Exemplo",
    identificadorInterno: "pdv-varejo-exemplo",
    descricao: "Frente de caixa (PDV) do Varejo Exemplo - integração ainda em preparação.",
    empresaId: "emp-demo-2",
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
    empresaId: "emp-demo-4",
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
