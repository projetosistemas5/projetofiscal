"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, RotateCcw } from "lucide-react";
import type { Empresa } from "@/lib/cadastros/types";
import {
  listarEmpresas,
  restaurarEmpresasDemonstracao,
} from "@/lib/cadastros/empresasService";
import { contarEstabelecimentosPorEmpresa } from "@/lib/cadastros/estabelecimentosService";
import { nomeDaUf } from "@/lib/cadastros/ufs";
import { useListaFiltrada } from "@/lib/hooks/useListaFiltrada";
import { Panel } from "@/components/ui/Panel";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { EmpresasTable } from "@/components/cadastros/EmpresasTable";
import { useToast } from "@/components/ui/ToastProvider";
import { Building2 } from "lucide-react";

export default function EmpresasPage() {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const { notificarSucesso } = useToast();

  useEffect(() => {
    setEmpresas(listarEmpresas());
  }, []);

  const ufsDisponiveis = useMemo(() => {
    if (!empresas) return [];
    const unicas = new Set(empresas.map((e) => e.endereco.uf));
    return Array.from(unicas).sort();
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
  } = useListaFiltrada<Empresa>({
    itens: empresas ?? [],
    camposBusca: (e) => [e.razaoSocial, e.nomeFantasia, e.cnpj],
    filtros: {
      situacao: (e, valor) => e.situacao === valor,
      uf: (e, valor) => e.endereco.uf === valor,
    },
    ordenacaoPadrao: { campo: "razaoSocial", direcao: "asc" },
    comparadores: {
      razaoSocial: (a, b) => a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR"),
      cnpj: (a, b) => a.cnpj.localeCompare(b.cnpj),
      situacao: (a, b) => a.situacao.localeCompare(b.situacao),
      estabelecimentos: (a, b) => contarEstabelecimentosPorEmpresa(a.id) - contarEstabelecimentosPorEmpresa(b.id),
      criadoEm: (a, b) => a.criadoEm.localeCompare(b.criadoEm),
    },
  });

  function handleRestaurar() {
    setEmpresas(restaurarEmpresasDemonstracao());
    notificarSucesso("Dados de demonstração de empresas restaurados.");
  }

  if (empresas === null) {
    return <div className="h-40" />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-neutral-900">Empresas</h1>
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
            href="/empresas/novo"
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Plus className="size-4" strokeWidth={1.75} />
            Novo cadastro
          </Link>
        </div>
      </div>

      <Panel titulo="Filtros">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" strokeWidth={1.75} />
            <Input
              value={busca}
              onChange={(e) => definirBusca(e.target.value)}
              placeholder="Buscar por razão social, nome fantasia ou CNPJ"
              className="pl-9"
            />
          </div>
          <Select value={valoresFiltro.situacao ?? ""} onChange={(e) => definirFiltro("situacao", e.target.value)}>
            <option value="">Todas as situações</option>
            <option value="ativo">Ativas</option>
            <option value="inativo">Inativas</option>
          </Select>
          <Select value={valoresFiltro.uf ?? ""} onChange={(e) => definirFiltro("uf", e.target.value)}>
            <option value="">Todas as UFs</option>
            {ufsDisponiveis.map((uf) => (
              <option key={uf} value={uf}>
                {uf} — {nomeDaUf(uf)}
              </option>
            ))}
          </Select>
        </div>
      </Panel>

      <Panel titulo={`Empresas cadastradas (${totalResultados})`}>
        {totalResultados === 0 ? (
          <EmptyState
            titulo="Nenhuma empresa encontrada"
            descricao="Ajuste os filtros ou cadastre uma nova empresa."
            icon={Building2}
          />
        ) : (
          <>
            <EmpresasTable
              empresas={itens}
              contarEstabelecimentos={contarEstabelecimentosPorEmpresa}
              ordenacao={ordenacao}
              onOrdenar={alternarOrdenacao}
            />
            <Pagination pagina={pagina} totalPaginas={totalPaginas} totalResultados={totalResultados} onMudarPagina={definirPagina} />
          </>
        )}
      </Panel>
    </div>
  );
}
