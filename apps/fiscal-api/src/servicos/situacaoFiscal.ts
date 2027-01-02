/**
 * Agregacao de "situacao fiscal" de um estabelecimento (Etapa 4.2, endpoint D) - NUNCA
 * reimplementa nenhuma regra: so compoe tres servicos ja existentes (configuracaoFiscal.ts,
 * certificados.ts, csc.ts), todos ja metadata-only (nenhum decifra PFX/CSC/KEK). Nenhum
 * segredo passa por aqui.
 */
import type { PgLike } from "@motor-fiscal/database";
import { consultarConfiguracaoFiscal, type Ambiente } from "./configuracaoFiscal.js";
import { consultarCertificadoAtivo, type CertificadoResumo } from "./certificados.js";
import { listarCsc } from "./csc.js";

export type PendenciaFiscal = "certificado_ausente" | "csc_ausente" | "numeracao_ausente";

export interface SituacaoFiscalResumo {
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
}

/**
 * `ambienteOverride` (Etapa 4.3.2, Portal): quando informado, a pendencia e calculada para ESSE
 * ambiente, nunca o `ambiente_ativo` atual do estabelecimento. Uso exclusivo do Portal, que
 * opera sempre sobre o ambiente JA FIXADO na sessao de trabalho autenticada (nunca o valor mais
 * recente de `configuracoes_fiscais`, que so o administrador pode mudar, e pode mudar enquanto
 * uma sessao de portal ainda esta em andamento). Omitido (como o endpoint /v1 ja fazia antes
 * desta etapa), o comportamento e identico ao original: deriva de `ambiente_ativo`.
 */
export async function consultarSituacaoFiscal(
  db: PgLike,
  estabelecimentoId: string,
  ambienteOverride?: Ambiente,
): Promise<SituacaoFiscalResumo | null> {
  const config = await consultarConfiguracaoFiscal(db, estabelecimentoId);
  if (!config) {
    return null;
  }
  const ambiente = ambienteOverride ?? config.ambienteAtivo;

  const [certificado, cscs] = await Promise.all([
    consultarCertificadoAtivo(db, estabelecimentoId, ambiente),
    listarCsc(db, estabelecimentoId, ambiente),
  ]);
  const cscAtivos = cscs.filter((c) => c.status === "ativo");

  const temNumeracaoNoAmbiente = config.series.some(
    (serie) => serie.serie === config.seriePadrao && serie.numeracao.some((n) => n.ambiente === ambiente),
  );

  const pendencias: PendenciaFiscal[] = [];
  if (!certificado) pendencias.push("certificado_ausente");
  if (cscAtivos.length === 0) pendencias.push("csc_ausente");
  if (!temNumeracaoNoAmbiente) pendencias.push("numeracao_ausente");

  return {
    estabelecimentoId,
    ambiente,
    prontoParaEmissao: pendencias.length === 0,
    pendencias,
    configuracaoFiscal: {
      uf: config.uf,
      inscricaoEstadual: config.inscricaoEstadual,
      versaoQrcode: config.versaoQrcode,
      seriePadrao: config.seriePadrao,
    },
    certificado: certificado
      ? { situacao: certificado.situacao, validadeInicio: certificado.validadeInicio, validadeFim: certificado.validadeFim }
      : null,
    csc: { quantidadeAtivos: cscAtivos.length },
  };
}
