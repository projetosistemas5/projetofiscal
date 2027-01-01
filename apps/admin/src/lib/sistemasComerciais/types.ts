/**
 * Sistemas comerciais e integracoes (Etapa 4 do painel administrativo).
 *
 * Divergencia conhecida com o schema real de simulacao
 * (packages/database/src/simulacao/schema.ts): a tabela `sistemas_comerciais`
 * la tem apenas `id`, `empresa_id` e `nome` - nada de identificador interno,
 * descricao, situacao, ambiente, URL da API, credenciais ou permissoes. Esta
 * etapa segue literalmente os campos pedidos no prompt (camada administrativa
 * ainda desconectada do backend), mas sem assumir que esse schema de
 * simulacao e o contrato definitivo de producao - a reconciliacao fica para
 * quando a integracao real existir (mesma logica ja aplicada as empresas e
 * estabelecimentos na Etapa 2, e documentada la em cadastros/types.ts).
 *
 * Tambem nao existe, no schema real, nenhuma tabela de autorizacao entre
 * sistema comercial e estabelecimento (so ha chaves diretas de
 * `solicitacoes_emissao` para um unico sistema_comercial_id e um unico
 * estabelecimento_id) - "estabelecimentos autorizados" e um conceito
 * introduzido aqui no painel, a frente do backend, exatamente como o pedido
 * desta etapa antecipa ("sem assumir que o schema de simulacao ja e o
 * contrato definitivo de producao").
 *
 * REESTRUTURACAO ARQUITETURAL (pos-Etapa 5): nao existe mais "empresa
 * responsavel" - um sistema comercial e autorizado diretamente por
 * ESTABELECIMENTO (ver AutorizacaoEstabelecimento abaixo), que e o portao de
 * autorizacao real. As permissoes do sistema (`permissoes`) agora usam o
 * catalogo CANONICO de operacoes protegidas (src/lib/permissoes/operacoes.ts),
 * compartilhado com as permissoes de grupo empresarial - antes havia um enum
 * `PermissaoSistema` paralelo e com nomes ligeiramente diferentes, risco de
 * divergencia que a reestruturacao pediu para eliminar.
 */
import type { AmbienteFiscalConfig, SituacaoCadastro } from "@/lib/cadastros/types";
import type { OperacaoProtegida } from "@/lib/permissoes/operacoes";

/** Ambiente em que o SISTEMA (como um todo) esta autorizado a operar - mais amplo que o ambiente de uma credencial individual. */
export type AmbientePermitidoSistema = "homologacao" | "producao" | "ambos";

export type SituacaoIntegracaoApi = "pendente" | "ativa" | "inativa";

/** Alias do catalogo canonico (src/lib/permissoes/operacoes.ts) - so operacoes com aplicavelASistemaComercial=true fazem sentido aqui. */
export type PermissaoSistema = OperacaoProtegida;

export interface SistemaComercial {
  id: string;
  nome: string;
  /** Identificador interno unico (slug) - nunca duplicado entre sistemas. */
  identificadorInterno: string;
  descricao?: string;
  situacao: SituacaoCadastro;
  ambientePermitido: AmbientePermitidoSistema;
  observacoes?: string;
  /** Informativa nesta etapa - nunca usada para nenhuma chamada HTTP real. */
  urlBaseApi?: string;
  situacaoIntegracao: SituacaoIntegracaoApi;
  /** Demonstrativa - nunca atualizada por nenhuma atividade real. */
  ultimaAtividadeEm: string | null;
  permissoes: PermissaoSistema[];
  criadoEm: string;
  atualizadoEm: string;
}

export type SistemaComercialFormValues = Omit<
  SistemaComercial,
  "id" | "criadoEm" | "atualizadoEm" | "ultimaAtividadeEm" | "situacaoIntegracao" | "permissoes"
>;

export type SituacaoAutorizacao = "autorizado" | "revogado";

/**
 * Vinculo (N:N) entre sistema comercial e estabelecimento. A situacao desta
 * autorizacao e INDEPENDENTE da situacao cadastral do sistema comercial e do
 * estabelecimento - um estabelecimento pode estar "autorizado" aqui mesmo que
 * o proprio estabelecimento esteja inativo (a interface so avisa disso, nao
 * revoga automaticamente - ver nota no painel de autorizacoes).
 */
export interface AutorizacaoEstabelecimento {
  id: string;
  sistemaComercialId: string;
  estabelecimentoId: string;
  situacao: SituacaoAutorizacao;
  autorizadoEm: string;
  revogadoEm: string | null;
}

/**
 * Credencial de acesso - SEMPRE um dado ficticio de demonstracao. O valor
 * exibido/armazenado ja nasce mascarado (ver gerarValorFicticioMascarado em
 * credenciaisService.ts): em nenhum momento existe, nem em memoria nem no
 * localStorage, uma string que pareca um segredo funcional de verdade.
 *
 * A implementacao REAL (fora do escopo desta etapa) devera acontecer no
 * backend (apps/fiscal-api), com geracao criptograficamente segura,
 * armazenamento de hash (nunca do segredo em texto puro), controle de
 * permissoes, revogacao e auditoria - nada disso e simulado aqui alem da
 * interface.
 */
export interface CredencialAcesso {
  id: string;
  sistemaComercialId: string;
  identificacao: string;
  ambiente: AmbienteFiscalConfig;
  valorMascarado: string;
  criadoEm: string;
  expiraEm: string | null;
  /** Revogacao e permanente (nunca "desrevogada") - mesma semantica de uma API key real. */
  revogadaEm: string | null;
}

export type SituacaoCredencial = "ativa" | "expirada" | "revogada";

export const LABEL_AMBIENTE_PERMITIDO_SISTEMA: Record<AmbientePermitidoSistema, string> = {
  homologacao: "Homologação",
  producao: "Produção",
  ambos: "Homologação e produção",
};

export const LABEL_SITUACAO_INTEGRACAO_API: Record<SituacaoIntegracaoApi, string> = {
  pendente: "Pendente de integração",
  ativa: "Ativa",
  inativa: "Inativa",
};

export const LABEL_SITUACAO_AUTORIZACAO: Record<SituacaoAutorizacao, string> = {
  autorizado: "Autorizado",
  revogado: "Revogado",
};

export const LABEL_SITUACAO_CREDENCIAL: Record<SituacaoCredencial, string> = {
  ativa: "Ativa",
  expirada: "Expirada",
  revogada: "Revogada",
};
