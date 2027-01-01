"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, RotateCcw, Store } from "lucide-react";
import type { Estabelecimento } from "@/lib/cadastros/types";
import {
  listarEstabelecimentos,
  restaurarEstabelecimentosDemonstracao,
} from "@/lib/cadastros/estabelecimentosService";
import { nomeDaUf } from "@/lib/cadastros/ufs";
import { useListaFiltrada } from "@/lib/hooks/useListaFiltrada";
import { Panel } from "@/components/ui/Panel";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { EstabelecimentosTable } from "@/components/cadastros/EstabelecimentosTable";
import { useToast } from "@/components/ui/ToastProvider";

export default function EstabelecimentosPage() {
  const [estabelecimentos, setEstabelecimentos] = useState<Estabelecimento[] | null>(null);
  const { notificarSucesso } = useToast();

  useEffect(() => {
    setEstabelecimentos(listarEstabelecimentos());
  }, []);

  const ufsDisponiveis = useMemo(() => {
    if (!estabelecimentos) return [];
    const unicas = new Set(estabelecimentos.map((e) => e.ufEmissao));
    return Array.from(unicas).sort();
  }, [estabelecimentos]);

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
  } = useListaFiltrada<Estabelecimento>({
    itens: estabelecimentos ?? [],
    camposBusca: (e) => [e.nomeFantasia, e.razaoSocial, e.cnpj, e.inscricaoEstadual],
    filtros: {
      situacao: (e, valor) => e.situacao === valor,
      uf: (e, valor) => e.ufEmissao === valor,
    },
    ordenacaoPadrao: { campo: "nomeFantasia", direcao: "asc" },
    comparadores: {
      nomeFantasia: (a, b) => a.nomeFantasia.localeCompare(b.nomeFantasia, "pt-BR"),
      razaoSocial: (a, b) => a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR"),
      cnpj: (a, b) => a.cnpj.localeCompare(b.cnpj),
      inscricaoEstadual: (a, b) => a.inscricaoEstadual.localeCompare(b.inscricaoEstadual),
      ufEmissao: (a, b) => a.ufEmissao.localeCompare(b.ufEmissao),
      ambiente: (a, b) => a.ambiente.localeCompare(b.ambiente),
      situacao: (a, b) => a.situacao.localeCompare(b.situacao),
    },
  });

  function handleRestaurar() {
    setEstabelecimentos(restaurarEstabelecimentosDemonstracao());
    notificarSucesso("Dados de demonstração de estabelecimentos restaurados.");
  }

  if (estabelecimentos === null) {
    return <div className="h-40" />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-neutral-900">Estabelecimentos</h1>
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
            href="/estabelecimentos/novo"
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
              placeholder="Buscar por nome fantasia, razão social ou CNPJ"
              className="pl-9"
            />
          </div>
          <Select value={valoresFiltro.situacao ?? ""} onChange={(e) => definirFiltro("situacao", e.target.value)}>
            <option value="">Todas as situações</option>
            <option value="ativo">Ativos</option>
            <option value="inativo">Inativos</option>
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

      <Panel titulo={`Estabelecimentos cadastrados (${totalResultados})`}>
        {totalResultados === 0 ? (
          <EmptyState
            titulo="Nenhum estabelecimento encontrado"
            descricao="Ajuste os filtros ou cadastre um novo estabelecimento."
            icon={Store}
          />
        ) : (
          <>
            <EstabelecimentosTable estabelecimentos={itens} ordenacao={ordenacao} onOrdenar={alternarOrdenacao} />
            <Pagination pagina={pagina} totalPaginas={totalPaginas} totalResultados={totalResultados} onMudarPagina={definirPagina} />
          </>
        )}
      </Panel>
    </div>
  );
}
