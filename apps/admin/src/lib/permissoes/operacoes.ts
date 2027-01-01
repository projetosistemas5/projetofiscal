/**
 * Catalogo CANONICO de operacoes protegidas (reestruturacao arquitetural
 * pos-Etapa 5: grupos empresariais + permissoes).
 *
 * Unica fonte de verdade das operacoes que existem de fato no projeto -
 * usada tanto pelas permissoes de Sistema Comercial (Etapa 4, antes um enum
 * `PermissaoSistema` separado e com nomes ligeiramente diferentes) quanto
 * pelas permissoes padrao de Grupo Empresarial e excecoes por estabelecimento
 * (secoes 5-7 do pedido de reestruturacao). Antes da unificacao existiam DOIS
 * catalogos parecidos, com risco real de divergirem com o tempo - exatamente
 * a "duplicidade de conceitos" que o pedido pediu para evitar.
 *
 * Cada operacao abaixo corresponde a uma funcionalidade REAL ja existente ou
 * ja proposta com especificacao concreta neste projeto:
 * - as 8 operacoes "fiscal" espelham 1:1 os endpoints ja propostos para a
 *   futura API /v1 (ver RELATORIO da Etapa 6 - nao implementada ainda, so
 *   desenhada) e os status/eventos ja existentes no simulador fiscal
 *   (apps/fiscal-api, packages/fiscal-core).
 * - as operacoes "configuracoes" espelham a aba "Configuracoes fiscais" do
 *   estabelecimento, ja implementada na Etapa 3
 *   (components/configuracaoFiscal/ConfiguracaoFiscalTab.tsx).
 * - as operacoes "administracao" espelham as capacidades de gestao de grupo
 *   ja implementadas ou pedidas nesta propria reestruturacao (secao 4).
 *
 * Nao inclui "administrar usuarios" nem "consultar relatorios fiscais": nao
 * existe, em nenhum lugar do projeto, um sistema de autenticacao de usuarios
 * do painel nem uma funcionalidade de relatorios - criar permissoes para
 * operacoes inexistentes violaria diretamente a instrucao "nao crie
 * permissoes ficticias sem correspondencia com uma operacao real".
 */

export type CategoriaOperacao = "fiscal" | "configuracoes" | "administracao";

export interface DefinicaoOperacao {
  categoria: CategoriaOperacao;
  label: string;
  descricao: string;
  /**
   * true = esta operacao pode ser concedida a um Sistema Comercial (Etapa 4,
   * SistemaComercial.permissoes) - so as operacoes fiscais fazem sentido para
   * uma integracao externa; nenhuma operacao de administracao/configuracao
   * jamais e delegavel a um sistema comercial.
   */
  aplicavelASistemaComercial: boolean;
}

export const OPERACOES_PROTEGIDAS = [
  // Fiscal - espelha os endpoints ja propostos para a futura API /v1.
  "consultar_estabelecimentos_autorizados",
  "consultar_configuracoes_fiscais",
  "emitir_nfce",
  "consultar_situacao_emissao",
  "consultar_documentos_fiscais",
  "consultar_xml",
  "solicitar_cancelamento",
  "consultar_eventos_fiscais",
  // Configuracoes - espelha a aba de Configuracoes Fiscais (Etapa 3).
  "alterar_configuracoes_fiscais",
  "gerenciar_certificados",
  "gerenciar_csc",
  "gerenciar_series_numeracao",
  // Administracao - gestao do proprio grupo empresarial.
  "visualizar_estabelecimentos_grupo",
  "administrar_integrantes_grupo",
  "alterar_dados_grupo",
  "alterar_controladora",
  "administrar_permissoes_grupo",
  "administrar_integracoes_sistemas_comerciais",
] as const;

export type OperacaoProtegida = (typeof OPERACOES_PROTEGIDAS)[number];

export const DEFINICAO_OPERACOES: Record<OperacaoProtegida, DefinicaoOperacao> = {
  consultar_estabelecimentos_autorizados: {
    categoria: "fiscal",
    label: "Consultar estabelecimentos autorizados",
    descricao: "Listar os estabelecimentos que o solicitante pode usar.",
    aplicavelASistemaComercial: true,
  },
  consultar_configuracoes_fiscais: {
    categoria: "fiscal",
    label: "Consultar configurações fiscais e disponibilidade",
    descricao: "Ler série, modelo, ambiente e situação de um estabelecimento (nunca certificado/CSC em texto puro).",
    aplicavelASistemaComercial: true,
  },
  emitir_nfce: {
    categoria: "fiscal",
    label: "Emitir NFC-e",
    descricao: "Solicitar a emissão de um novo documento fiscal.",
    aplicavelASistemaComercial: true,
  },
  consultar_situacao_emissao: {
    categoria: "fiscal",
    label: "Consultar situação de emissão",
    descricao: "Acompanhar o processamento de uma solicitação de emissão.",
    aplicavelASistemaComercial: true,
  },
  consultar_documentos_fiscais: {
    categoria: "fiscal",
    label: "Consultar documentos fiscais",
    descricao: "Consultar um documento fiscal autorizado/rejeitado por chave de acesso.",
    aplicavelASistemaComercial: true,
  },
  consultar_xml: {
    categoria: "fiscal",
    label: "Consultar XML autorizado",
    descricao: "Recuperar o XML de um documento já autorizado.",
    aplicavelASistemaComercial: true,
  },
  solicitar_cancelamento: {
    categoria: "fiscal",
    label: "Solicitar cancelamento",
    descricao: "Solicitar o cancelamento de um documento autorizado.",
    aplicavelASistemaComercial: true,
  },
  consultar_eventos_fiscais: {
    categoria: "fiscal",
    label: "Consultar eventos fiscais",
    descricao: "Consultar o histórico de eventos (cancelamento, EPEC, carta de correção) de um documento.",
    aplicavelASistemaComercial: true,
  },
  alterar_configuracoes_fiscais: {
    categoria: "configuracoes",
    label: "Alterar configurações fiscais",
    descricao: "Alterar série, numeração, ambiente ou parâmetros fiscais de um estabelecimento.",
    aplicavelASistemaComercial: false,
  },
  gerenciar_certificados: {
    categoria: "configuracoes",
    label: "Gerenciar certificados digitais",
    descricao: "Cadastrar, substituir ou revogar o certificado de um estabelecimento.",
    aplicavelASistemaComercial: false,
  },
  gerenciar_csc: {
    categoria: "configuracoes",
    label: "Gerenciar CSC",
    descricao: "Cadastrar ou revogar o CSC de um estabelecimento.",
    aplicavelASistemaComercial: false,
  },
  gerenciar_series_numeracao: {
    categoria: "configuracoes",
    label: "Gerenciar séries e numeração",
    descricao: "Alterar série padrão e controle de numeração fiscal.",
    aplicavelASistemaComercial: false,
  },
  visualizar_estabelecimentos_grupo: {
    categoria: "administracao",
    label: "Visualizar estabelecimentos do grupo",
    descricao: "Ver a lista de estabelecimentos integrantes do grupo.",
    aplicavelASistemaComercial: false,
  },
  administrar_integrantes_grupo: {
    categoria: "administracao",
    label: "Administrar integrantes do grupo",
    descricao: "Incluir ou remover o vínculo de estabelecimentos ao grupo.",
    aplicavelASistemaComercial: false,
  },
  alterar_dados_grupo: {
    categoria: "administracao",
    label: "Alterar dados administrativos do grupo",
    descricao: "Alterar nome, descrição ou arquivar/reativar o grupo.",
    aplicavelASistemaComercial: false,
  },
  alterar_controladora: {
    categoria: "administracao",
    label: "Alterar controladora",
    descricao: "Trocar o estabelecimento controlador do grupo.",
    aplicavelASistemaComercial: false,
  },
  administrar_permissoes_grupo: {
    categoria: "administracao",
    label: "Administrar permissões do grupo",
    descricao: "Definir permissões padrão do grupo e exceções por estabelecimento.",
    aplicavelASistemaComercial: false,
  },
  administrar_integracoes_sistemas_comerciais: {
    categoria: "administracao",
    label: "Administrar integrações com sistemas comerciais",
    descricao: "Conceder ou revogar a autorização de sistemas comerciais nos estabelecimentos do grupo.",
    aplicavelASistemaComercial: false,
  },
};

export const LABEL_CATEGORIA_OPERACAO: Record<CategoriaOperacao, string> = {
  fiscal: "Operações fiscais",
  configuracoes: "Configurações",
  administracao: "Administração",
};

export function operacoesPorCategoria(categoria: CategoriaOperacao): OperacaoProtegida[] {
  return OPERACOES_PROTEGIDAS.filter((op) => DEFINICAO_OPERACOES[op].categoria === categoria);
}

/** Subconjunto delegável a um Sistema Comercial (Etapa 4) - nunca administração/configurações. */
export const OPERACOES_SISTEMA_COMERCIAL: OperacaoProtegida[] = OPERACOES_PROTEGIDAS.filter(
  (op) => DEFINICAO_OPERACOES[op].aplicavelASistemaComercial,
);
