"use client";

import { useEffect, useMemo, useState } from "react";
import { FileCheck2, CheckCircle2, XCircle, Clock, AlertTriangle, HelpCircle, Percent } from "lucide-react";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import { listarEstabelecimentos } from "@/lib/cadastros/estabelecimentosService";
import { listarSistemasComerciais } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { listarDocumentosFiscais } from "@/lib/documentosFiscais/documentosFiscaisService";
import { calcularIndicadoresOperacionais, filtrarDocumentos, type FiltrosOperacionais } from "@/lib/documentosFiscais/calculos";
import { FiltrosOperacionaisBar } from "@/components/documentosFiscais/FiltrosOperacionaisBar";
import { Panel } from "@/components/ui/Panel";
import { StatCard } from "@/components/dashboard/StatCard";
import { EmissoesChart } from "@/components/dashboard/EmissoesChart";
import { StatusDistribution } from "@/components/dashboard/StatusDistribution";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import type { DocumentoFiscal } from "@/lib/documentosFiscais/types";

export default function MonitoramentoOperacionalPage() {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [estabelecimentos, setEstabelecimentos] = useState<Estabelecimento[] | null>(null);
  const [sistemas, setSistemas] = useState<SistemaComercial[] | null>(null);
  const [documentos, setDocumentos] = useState<DocumentoFiscal[] | null>(null);
  const [filtros, setFiltros] = useState<FiltrosOperacionais>({});

  useEffect(() => {
    setEmpresas(listarEmpresas());
    setEstabelecimentos(listarEstabelecimentos());
    setSistemas(listarSistemasComerciais());
    setDocumentos(listarDocumentosFiscais());
  }, []);

  const indicadores = useMemo(() => {
    if (!documentos) return null;
    return calcularIndicadoresOperacionais(filtrarDocumentos(documentos, filtros));
  }, [documentos, filtros]);

  if (empresas === null || estabelecimentos === null || sistemas === null || documentos === null || !indicadores) {
    return <div className="h-40" />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-neutral-900">Monitoramento de emissões</h1>
        <p className="text-sm text-neutral-500">
          Dados de demonstração, internamente coerentes — não representam operações fiscais reais.
        </p>
      </div>

      <FiltrosOperacionaisBar
        filtros={filtros}
        onMudar={setFiltros}
        empresas={empresas}
        estabelecimentos={estabelecimentos}
        sistemasComerciais={sistemas}
        camposVisiveis={{ busca: false }}
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Total de documentos" valor={String(indicadores.totalDocumentos)} icon={FileCheck2} tom="neutro" />
        <StatCard label="Autorizados" valor={String(indicadores.autorizados)} icon={CheckCircle2} tom="brand" />
        <StatCard label="Rejeitados" valor={String(indicadores.rejeitados)} icon={XCircle} tom="red" />
        <StatCard label="Pendentes" valor={String(indicadores.pendentes)} icon={Clock} tom="amber" />
        <StatCard label="Com falha de comunicação" valor={String(indicadores.comFalha)} icon={AlertTriangle} tom="amber" />
        <StatCard
          label="Exigem verificação"
          valor={String(indicadores.situacoesQueExigemVerificacao)}
          icon={HelpCircle}
          tom={indicadores.situacoesQueExigemVerificacao > 0 ? "red" : "neutro"}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <StatCard label="Taxa de autorização" valor={`${indicadores.taxaAutorizacao}%`} icon={Percent} tom="brand" />
          <p className="mt-2 text-xs text-neutral-400">Autorizados sobre o total de documentos no período filtrado.</p>
        </div>
        <Panel titulo="Volume de operações por período" className="sm:col-span-2">
          <EmissoesChart dados={indicadores.serieEmissoes} />
        </Panel>
      </div>

      <Panel titulo="Distribuição por situação">
        <StatusDistribution dados={indicadores.distribuicaoStatus} />
      </Panel>
    </div>
  );
}
