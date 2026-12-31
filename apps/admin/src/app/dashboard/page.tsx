"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, Store, FileText, CheckCircle2, XCircle, Clock, TrendingUp } from "lucide-react";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import { listarEstabelecimentos } from "@/lib/cadastros/estabelecimentosService";
import { listarDocumentosFiscais } from "@/lib/documentosFiscais/documentosFiscaisService";
import { construirDashboardResumo } from "@/lib/documentosFiscais/calculos";
import { StatCard } from "@/components/dashboard/StatCard";
import { EmissoesChart } from "@/components/dashboard/EmissoesChart";
import { StatusDistribution } from "@/components/dashboard/StatusDistribution";
import { UltimasEmissoesTable } from "@/components/dashboard/UltimasEmissoesTable";
import { RejeicoesRecentesList } from "@/components/dashboard/RejeicoesRecentesList";
import { AmbienteHealthPanel } from "@/components/dashboard/AmbienteHealthPanel";
import { Panel } from "@/components/ui/Panel";
import type { DashboardResumo } from "@/lib/types";

/**
 * Desde a Etapa 5, os números aqui deixam de vir de um mock estático
 * (lib/mocks/dashboard.ts) e passam a ser calculados por
 * `construirDashboardResumo`, a MESMA função usada pelo Dashboard
 * operacional (app/emissoes/page.tsx) - nunca duas fontes de cálculo para
 * os mesmos indicadores (pedido explícito da seção 10 do Etapa 5). Por
 * isso esta página virou componente cliente (precisa ler os dados de
 * Empresas/Estabelecimentos/Documentos, hoje em localStorage/memória).
 */
export default function DashboardPage() {
  const [dados, setDados] = useState<DashboardResumo | null>(null);

  useEffect(() => {
    const empresas = listarEmpresas();
    const estabelecimentos = listarEstabelecimentos();
    const documentos = listarDocumentosFiscais();
    const nomeEstabelecimento = (id: string) => estabelecimentos.find((e) => e.id === id)?.nomeFantasia ?? id;
    setDados(
      construirDashboardResumo(documentos, empresas.length, estabelecimentos.length, {
        nomeEmpresa: (id) => empresas.find((e) => e.id === id)?.razaoSocial ?? id,
        nomeEstabelecimento,
      }),
    );
  }, []);

  if (!dados) return <div className="h-40" />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-2.5">
        <p className="text-xs text-neutral-500">
          <span className="font-medium text-neutral-700">Dados de demonstração.</span> Esta visão ainda não está
          conectada à API do Motor Fiscal — os números abaixo são fictícios, porém calculados a partir do mesmo dataset
          usado em Monitoramento de emissões.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Empresas cadastradas" valor={String(dados.totalEmpresas)} icon={Building2} tom="neutro" />
        <StatCard label="Estabelecimentos" valor={String(dados.totalEstabelecimentos)} icon={Store} tom="neutro" />
        <StatCard
          label="Documentos emitidos (demonstração)"
          valor={dados.documentosNoMes.toLocaleString("pt-BR")}
          icon={FileText}
          tom="brand"
        />
        <StatCard label="Taxa de sucesso" valor={`${dados.taxaSucesso.toLocaleString("pt-BR")}%`} icon={TrendingUp} tom="brand" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Autorizados" valor={dados.autorizados.toLocaleString("pt-BR")} icon={CheckCircle2} tom="brand" />
        <StatCard label="Rejeitados" valor={dados.rejeitados.toLocaleString("pt-BR")} icon={XCircle} tom="red" />
        <StatCard label="Pendentes" valor={dados.pendentes.toLocaleString("pt-BR")} icon={Clock} tom="amber" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel titulo="Volume de emissões por período" className="xl:col-span-2">
          <EmissoesChart dados={dados.serieEmissoes} />
        </Panel>
        <Panel titulo="Distribuição por situação">
          <StatusDistribution dados={dados.distribuicaoStatus} />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel titulo="Últimas emissões" className="xl:col-span-2">
          <UltimasEmissoesTable dados={dados.ultimasEmissoes} />
        </Panel>
        <Panel titulo="Rejeições recentes">
          <RejeicoesRecentesList dados={dados.rejeicoesRecentes} />
        </Panel>
      </div>

      <Panel titulo="Saúde do ambiente">
        <AmbienteHealthPanel dados={dados.indicadoresSaude} />
      </Panel>
    </div>
  );
}
