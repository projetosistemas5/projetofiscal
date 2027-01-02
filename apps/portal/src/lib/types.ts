/**
 * Contratos do Portal - copiados a partir da leitura direta de apps/fiscal-api (rotasPortal.ts
 * + servicos/autenticacaoPortal.ts + servicos/configuracaoPortal.ts + servicos/certificados.ts +
 * servicos/csc.ts + servicos/situacaoFiscal.ts), nunca inventados. Qualquer mudança aqui deve
 * refletir uma mudança real e já aprovada no backend, nunca o contrário.
 */

export type Ambiente = "homologacao" | "producao";

export type SituacaoSessao = "pendente" | "aguardando_verificacao" | "em_andamento" | "concluida" | "cancelada" | "expirada" | "revogada";

export interface SolicitarOtpResposta {
  sessaoId: string;
  emailMascarado: string;
  expiraEm: string;
}

export interface ConfirmarOtpResposta {
  sessaoId: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
  expiraEm: string;
}

export interface SessaoTrabalhoAtual {
  sessaoId: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
  situacao: SituacaoSessao;
  expiraEm: string;
}

export type PendenciaFiscal = "certificado_ausente" | "csc_ausente" | "numeracao_ausente";

export interface CertificadoResumo {
  id: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
  situacao: "ativo" | "substituido" | "revogado";
  fingerprint: string | null;
  validadeInicio: string;
  validadeFim: string;
  criadoEm: string;
}

export interface CscAtivoPortal {
  id: string;
  identificadorCsc: string;
  status: "ativo" | "revogado";
  dataAtivacao: string;
}

export interface CscResumo {
  id: string;
  estabelecimentoId: string;
  ambiente: Ambiente;
  identificadorCsc: string;
  status: "ativo" | "revogado";
  dataAtivacao: string;
  dataRevogacao: string | null;
}

export interface ConfiguracaoPortalResposta {
  estabelecimentoId: string;
  ambiente: Ambiente;
  prontoParaEmissao: boolean;
  pendencias: PendenciaFiscal[];
  configuracaoFiscal: {
    uf: string;
    inscricaoEstadual: string;
    versaoQrcode: "2.00" | "3.00";
    seriePadrao: number;
  };
  certificado: Pick<CertificadoResumo, "situacao" | "validadeInicio" | "validadeFim"> | null;
  csc: { quantidadeAtivos: number };
  cscAtivos: CscAtivoPortal[];
}

/** Corpo de erro que toda resposta de falha do portal devolve (ver rotasPortal.ts). */
export interface ErroPortalResposta {
  erro: string;
  pendencias?: PendenciaFiscal[];
}
