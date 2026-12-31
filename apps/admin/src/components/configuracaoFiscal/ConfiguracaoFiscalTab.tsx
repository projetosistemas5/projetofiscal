"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { Estabelecimento } from "@/lib/cadastros/types";
import { LABEL_AMBIENTE_FISCAL } from "@/lib/cadastros/types";
import type { CertificadoDigital, ConfiguracaoCsc, SerieNumeracao } from "@/lib/configuracaoFiscal/types";
import { buscarCertificadoPorEstabelecimento, restaurarCertificadoDoEstabelecimento } from "@/lib/configuracaoFiscal/certificadoService";
import { listarCscPorEstabelecimento, restaurarCscDoEstabelecimento } from "@/lib/configuracaoFiscal/cscService";
import { listarSeriesPorEstabelecimento, restaurarSeriesDoEstabelecimento } from "@/lib/configuracaoFiscal/serieNumeracaoService";
import { calcularSituacaoCertificado, calcularSituacaoConfiguracaoFiscal } from "@/lib/configuracaoFiscal/derivacoes";
import { apresentarSituacaoCertificado } from "./apresentacao";
import { ResumoSituacaoFiscal, type ItemResumoFiscal } from "./ResumoSituacaoFiscal";
import { IdentificacaoFiscalPanel } from "./IdentificacaoFiscalPanel";
import { CertificadoDigitalPanel } from "./CertificadoDigitalPanel";
import { CscPanel } from "./CscPanel";
import { SerieNumeracaoPanel } from "./SerieNumeracaoPanel";
import { ParametrosEstaduaisPanel } from "./ParametrosEstaduaisPanel";
import { useToast } from "@/components/ui/ToastProvider";

export function ConfiguracaoFiscalTab({ estabelecimento }: { estabelecimento: Estabelecimento }) {
  const [certificado, setCertificado] = useState<CertificadoDigital | null>(null);
  const [cscs, setCscs] = useState<ConfiguracaoCsc[]>([]);
  const [series, setSeries] = useState<SerieNumeracao[]>([]);
  const [carregado, setCarregado] = useState(false);
  const { notificarSucesso } = useToast();

  useEffect(() => {
    setCertificado(buscarCertificadoPorEstabelecimento(estabelecimento.id));
    setCscs(listarCscPorEstabelecimento(estabelecimento.id));
    setSeries(listarSeriesPorEstabelecimento(estabelecimento.id));
    setCarregado(true);
  }, [estabelecimento.id]);

  if (!carregado) return <div className="h-40" />;

  const cscDoAmbienteAtual = cscs.find((c) => c.ambiente === estabelecimento.ambiente) ?? null;
  const serieDoAmbienteAtual = series.find((s) => s.ambiente === estabelecimento.ambiente) ?? null;

  const situacaoConfiguracaoFiscal = calcularSituacaoConfiguracaoFiscal({
    estabelecimento,
    certificado,
    cscDoAmbienteAtual,
    serieDoAmbienteAtual,
  });

  const situacaoCertificado = calcularSituacaoCertificado(certificado);
  const apresentacaoCertificado = apresentarSituacaoCertificado(situacaoCertificado);
  const rotuloAmbiente = LABEL_AMBIENTE_FISCAL[estabelecimento.ambiente];

  const itensResumo: ItemResumoFiscal[] = [
    {
      label: "Certificado digital válido",
      ok: situacaoCertificado === "valido" || situacaoCertificado === "proximo_vencimento",
      detalhe: apresentacaoCertificado.label,
    },
    {
      label: `CSC configurado (${rotuloAmbiente})`,
      ok: cscDoAmbienteAtual?.situacao === "configurado",
      detalhe: cscDoAmbienteAtual ? "Configurado" : "Não configurado",
    },
    {
      label: `Série ativa (${rotuloAmbiente})`,
      ok: serieDoAmbienteAtual?.situacao === "ativa",
      detalhe: serieDoAmbienteAtual ? `Série ${serieDoAmbienteAtual.serie}` : "Não definida",
    },
  ];

  function handleRestaurar() {
    setCertificado(restaurarCertificadoDoEstabelecimento(estabelecimento.id));
    setCscs(restaurarCscDoEstabelecimento(estabelecimento.id));
    setSeries(restaurarSeriesDoEstabelecimento(estabelecimento.id));
    notificarSucesso("Configurações fiscais de demonstração deste estabelecimento restauradas.");
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <ResumoSituacaoFiscal situacao={situacaoConfiguracaoFiscal} itens={itensResumo} />
        </div>
        <div className="space-y-5 lg:col-span-2">
          <IdentificacaoFiscalPanel estabelecimento={estabelecimento} situacaoConfiguracaoFiscal={situacaoConfiguracaoFiscal} />
        </div>
      </div>

      <CertificadoDigitalPanel
        estabelecimentoId={estabelecimento.id}
        cnpjEstabelecimento={estabelecimento.cnpj}
        certificado={certificado}
        onAtualizado={setCertificado}
      />

      <CscPanel
        estabelecimentoId={estabelecimento.id}
        ambienteAtual={estabelecimento.ambiente}
        cscs={cscs}
        onAtualizado={(csc) => setCscs((atual) => [...atual.filter((c) => c.ambiente !== csc.ambiente), csc])}
      />

      <SerieNumeracaoPanel
        estabelecimentoId={estabelecimento.id}
        ambienteAtual={estabelecimento.ambiente}
        series={series}
        onAtualizado={(serie) => setSeries((atual) => [...atual.filter((s) => s.ambiente !== serie.ambiente), serie])}
      />

      <ParametrosEstaduaisPanel uf={estabelecimento.ufEmissao} />

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleRestaurar}
          className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-500 hover:bg-neutral-50"
        >
          <RotateCcw className="size-3.5" strokeWidth={1.75} />
          Restaurar configuração fiscal deste estabelecimento
        </button>
      </div>
    </div>
  );
}
