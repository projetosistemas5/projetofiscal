"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, RotateCcw, Plug } from "lucide-react";
import type { Empresa } from "@/lib/cadastros/types";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import { LABEL_AMBIENTE_PERMITIDO_SISTEMA } from "@/lib/sistemasComerciais/types";
import { listarSistemasComerciais, restaurarSistemasComerciaisDemonstracao } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { useListaFiltrada } from "@/lib/hooks/useListaFiltrada";
import { Panel } from "@/components/ui/Panel";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { SistemasComerciaisTable } from "@/components/sistemasComerciais/SistemasComerciaisTable";
import { useToast } from "@/components/ui/ToastProvider";

export default function SistemasIntegradosPage() {
  const [sistemas, setSistemas] = useState<SistemaComercial[] | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const { notificarSucesso } = useToast();

  useEffect(() => {
    setSistemas(listarSistemasComerciais());
    setEmpresas(listarEmpresas());
  }, []);

  const empresaPorId = useMemo(() => {
    const mapa = new Map((empresas ?? []).map((e) => [e.id, e]));
    return (id: string) => mapa.get(id);
  }, [empresas]);

  const {
    busca,
    definirBusca,
    valoresFiltro,
    definirFiltro,
    ordenacao,
    alternarOrdenacao,
    pagina,
    definirPagina,
    totalPaginas,
    totalResultados,
    itens,
  } = useListaFiltrada<SistemaComercial>({
    itens: sistemas ?? [],
    camposBusca: (s) => [s.nome, s.identificadorInterno],
    filtros: {
      situacao: (s, valor) => s.situacao === valor,
      empresaId: (s, valor) => s.empresaId === valor,
      ambiente: (s, valor) => s.ambientePermitido === valor,
    },
    ordenacaoPadrao: { campo: "nome", direcao: "asc" },
    comparadores: {
      nome: (a, b) => a.nome.localeCompare(b.nome, "pt-BR"),
      empresa: (a, b) =>
        (empresaPorId(a.empresaId)?.razaoSocial ?? "").localeCompare(empresaPorId(b.empresaId)?.razaoSocial ?? "", "pt-BR"),
      situacao: (a, b) => a.situacao.localeCompare(b.situacao),
      ambiente: (a, b) => a.ambientePermitido.localeCompare(b.ambientePermitido),
      criadoEm: (a, b) => a.criadoEm.localeCompare(b.criadoEm),
      ultimaAtividadeEm: (a, b) => (a.ultimaAtividadeEm ?? "").localeCompare(b.ultimaAtividadeEm ?? ""),
    },
  });

  function handleRestaurar() {
    setSistemas(restaurarSistemasComerciaisDemonstracao());
    notificarSucesso("Dados de demonstração de sistemas comerciais restaurados.");
  }

  if (sistemas === null || empresas === null) {
    return <div className="h-40" />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-neutral-900">Sistemas comerciais e integrações</h1>
          <p className="text-sm text-neutral-500">Dados de demonstração — persistidos localmente neste navegador.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRestaurar}
            title="Restaurar dados de demonstração"
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50"
          >
            <RotateCcw className="size-4" strokeWidth={1.75} />
            Restaurar demonstração
          </button>
          <Link
            href="/sistemas-integrados/novo"
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Plus className="size-4" strokeWidth={1.75} />
            Novo cadastro
          </Link>
        </div>
      </div>

      <Panel titulo="Filtros">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" strokeWidth={1.75} />
            <Input value={busca} onChange={(e) => definirBusca(e.target.value)} placeholder="Buscar por nome ou identificador" className="pl-9" />
          </div>
          <Select value={valoresFiltro.empresaId ?? ""} onChange={(e) => definirFiltro("empresaId", e.target.value)}>
            <option value="">Todas as empresas</option>
            {empresas.map((empresa) => (
              <option key={empresa.id} value={empresa.id}>
                {empresa.razaoSocial}
              </option>
            ))}
          </Select>
          <Select value={valoresFiltro.situacao ?? ""} onChange={(e) => definirFiltro("situacao", e.target.value)}>
            <option value="">Todas as situações</option>
            <option value="ativo">Ativos</option>
            <option value="inativo">Inativos</option>
          </Select>
          <Select value={valoresFiltro.ambiente ?? ""} onChange={(e) => definirFiltro("ambiente", e.target.value)} className="lg:col-span-1">
            <option value="">Todos os ambientes</option>
            {Object.entries(LABEL_AMBIENTE_PERMITIDO_SISTEMA).map(([valor, label]) => (
              <option key={valor} value={valor}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </Panel>

      <Panel titulo={`Sistemas comerciais cadastrados (${totalResultados})`}>
        {totalResultados === 0 ? (
          <EmptyState titulo="Nenhum sistema comercial encontrado" descricao="Ajuste os filtros ou cadastre um novo sistema." icon={Plug} />
        ) : (
          <>
            <SistemasComerciaisTable sistemas={itens} empresaPorId={empresaPorId} ordenacao={ordenacao} onOrdenar={alternarOrdenacao} />
            <Pagination pagina={pagina} totalPaginas={totalPaginas} totalResultados={totalResultados} onMudarPagina={definirPagina} />
          </>
        )}
      </Panel>
    </div>
  );
}
