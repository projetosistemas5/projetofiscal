/**
 * Catalogo CANONICO de operacoes protegidas (Etapa 6 - API de integracao /v1).
 *
 * Copia FIEL (mesmos valores, mesma ordem, mesmo subconjunto aplicavel a
 * sistema comercial) de apps/admin/src/lib/permissoes/operacoes.ts - nunca
 * inventada aqui. Nao importada diretamente do painel administrativo porque
 * esta etapa e EXPLICITAMENTE proibida de alterar/conectar o painel (secao 12
 * do pedido da Etapa 6: "nao conectar ou modificar o painel administrativo"),
 * e apps/admin nao e um pacote do workspace que outro app possa importar.
 *
 * PENDENCIA EXPLICITA (documentada tambem no relatorio da Etapa 6, nao
 * escondida): existe agora uma DUPLICACAO deliberada entre este arquivo e o
 * do painel. Ate o painel administrativo ganhar um backend real e puder
 * importar este pacote partilhado em vez de manter sua propria copia, as
 * duas listas precisam ser mantidas sincronizadas manualmente se uma
 * operacao for adicionada/renomeada - risco aceito, nao uma omissao.
 */

export type CategoriaOperacao = "fiscal" | "configuracoes" | "administracao";

export interface DefinicaoOperacao {
  categoria: CategoriaOperacao;
  label: string;
  aplicavelASistemaComercial: boolean;
}

export const OPERACOES_PROTEGIDAS = [
  // Fiscal - espelha os endpoints da API /v1 (Etapa 6).
  "consultar_estabelecimentos_autorizados",
  "consultar_configuracoes_fiscais",
  "emitir_nfce",
  "consultar_situacao_emissao",
  "consultar_documentos_fiscais",
  "consultar_xml",
  "solicitar_cancelamento",
  "consultar_eventos_fiscais",
  // Configuracoes - espelha a aba de Configuracoes Fiscais do painel (Etapa 3).
  "alterar_configuracoes_fiscais",
  "gerenciar_certificados",
  "gerenciar_csc",
  "gerenciar_series_numeracao",
  // Portal de configuracao fiscal por link seguro (Etapa 4.2) - ao contrario das
  // quatro operacoes de configuracao acima (sempre administrativas, nunca
  // delegaveis), estas duas SAO aplicaveis a sistema comercial: e o proprio
  // sistema comercial do cliente que solicita/cancela a sessao de configuracao
  // em nome do estabelecimento, nunca o painel administrativo.
  "solicitar_configuracao_fiscal",
  "gerenciar_sessao_configuracao_fiscal",
  // Administracao - gestao do proprio grupo empresarial (painel).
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
    aplicavelASistemaComercial: true,
  },
  consultar_configuracoes_fiscais: {
    categoria: "fiscal",
    label: "Consultar configurações fiscais e disponibilidade",
    aplicavelASistemaComercial: true,
  },
  emitir_nfce: {
    categoria: "fiscal",
    label: "Emitir NFC-e",
    aplicavelASistemaComercial: true,
  },
  consultar_situacao_emissao: {
    categoria: "fiscal",
    label: "Consultar situação de emissão",
    aplicavelASistemaComercial: true,
  },
  consultar_documentos_fiscais: {
    categoria: "fiscal",
    label: "Consultar documentos fiscais",
    aplicavelASistemaComercial: true,
  },
  consultar_xml: {
    categoria: "fiscal",
    label: "Consultar XML autorizado",
    aplicavelASistemaComercial: true,
  },
  solicitar_cancelamento: {
    categoria: "fiscal",
    label: "Solicitar cancelamento",
    aplicavelASistemaComercial: true,
  },
  consultar_eventos_fiscais: {
    categoria: "fiscal",
    label: "Consultar eventos fiscais",
    aplicavelASistemaComercial: true,
  },
  alterar_configuracoes_fiscais: {
    categoria: "configuracoes",
    label: "Alterar configurações fiscais",
    aplicavelASistemaComercial: false,
  },
  gerenciar_certificados: {
    categoria: "configuracoes",
    label: "Gerenciar certificados digitais",
    aplicavelASistemaComercial: false,
  },
  gerenciar_csc: {
    categoria: "configuracoes",
    label: "Gerenciar CSC",
    aplicavelASistemaComercial: false,
  },
  gerenciar_series_numeracao: {
    categoria: "configuracoes",
    label: "Gerenciar séries e numeração",
    aplicavelASistemaComercial: false,
  },
  solicitar_configuracao_fiscal: {
    categoria: "configuracoes",
    label: "Solicitar sessão de configuração fiscal",
    aplicavelASistemaComercial: true,
  },
  gerenciar_sessao_configuracao_fiscal: {
    categoria: "configuracoes",
    label: "Cancelar sessão de configuração fiscal",
    aplicavelASistemaComercial: true,
  },
  visualizar_estabelecimentos_grupo: {
    categoria: "administracao",
    label: "Visualizar estabelecimentos do grupo",
    aplicavelASistemaComercial: false,
  },
  administrar_integrantes_grupo: {
    categoria: "administracao",
    label: "Administrar integrantes do grupo",
    aplicavelASistemaComercial: false,
  },
  alterar_dados_grupo: {
    categoria: "administracao",
    label: "Alterar dados administrativos do grupo",
    aplicavelASistemaComercial: false,
  },
  alterar_controladora: {
    categoria: "administracao",
    label: "Alterar controladora",
    aplicavelASistemaComercial: false,
  },
  administrar_permissoes_grupo: {
    categoria: "administracao",
    label: "Administrar permissões do grupo",
    aplicavelASistemaComercial: false,
  },
  administrar_integracoes_sistemas_comerciais: {
    categoria: "administracao",
    label: "Administrar integrações com sistemas comerciais",
    aplicavelASistemaComercial: false,
  },
};

/** Subconjunto delegável a um Sistema Comercial - nunca administração/configurações. */
export const OPERACOES_SISTEMA_COMERCIAL: OperacaoProtegida[] = OPERACOES_PROTEGIDAS.filter(
  (op) => DEFINICAO_OPERACOES[op].aplicavelASistemaComercial,
);
