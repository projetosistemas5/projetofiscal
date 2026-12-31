"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Search, RotateCcw, X } from "lucide-react";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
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
import { Store } from "lucide-react";

function EstabelecimentosPageConteudo() {
  const searchParams = useSearchParams();
  const empresaIdNaUrl = searchParams.get("empresaId") ?? "";

  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [estabelecimentos, setEstabelecimentos] = useState<Estabelecimento[] | null>(null);
  const { notificarSucesso } = useToast();

  useEffect(() => {
    setEmpresas(listarEmpresas());
    setEstabelecimentos(listarEstabelecimentos());
  }, []);

  const empresaFiltrada = useMemo(
    () => (empresaIdNaUrl ? (empresas ?? []).find((e) => e.id === empresaIdNaUrl) : undefined),
    [empresas, empresaIdNaUrl],
  );

  const empresaPorId = useMemo(() => {
    const mapa = new Map((empresas ?? []).map((e) => [e.id, e]));
    return (id: string) => mapa.get(id);
  }, [empresas]);

  const ufsDisponiveis = useMemo(() => {
    if (!estabelecimentos) return [];
    const unicas = new Set(estabelecimentos.map((e) => e.ufEmissao));
    return Array.from(unicas).sort();
  }, [estabelecimentos]);

  const itensBase = useMemo(() => {
    if (!estabelecimentos) return [];
    return empresaIdNaUrl ? estabelecimentos.filter((e) => e.empresaId === empresaIdNaUrl) : estabelecimentos;
  }, [estabelecimentos, empresaIdNaUrl]);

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
    itens: itensBase,
    camposBusca: (e) => [e.nomeFantasia, e.cnpj, e.inscricaoEstadual, empresaPorId(e.empresaId)?.razaoSocial ?? ""],
    filtros: {
      situacao: (e, valor) => e.situacao === valor,
      uf: (e, valor) => e.ufEmissao === valor,
    },
    ordenacaoPadrao: { campo: "nomeFantasia", direcao: "asc" },
    comparadores: {
      nomeFantasia: (a, b) => a.nomeFantasia.localeCompare(b.nomeFantasia, "pt-BR"),
      cnpj: (a, b) => a.cnpj.localeCompare(b.cnpj),
      empresa: (a, b) =>
        (empresaPorId(a.empresaId)?.razaoSocial ?? "").localeCompare(empresaPorId(b.empresaId)?.razaoSocial ?? "", "pt-BR"),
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

  if (empresas === null || estabelecimentos === null) {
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
            href={empresaIdNaUrl ? `/estabelecimentos/novo?empresaId=${empresaIdNaUrl}` : "/estabelecimentos/novo"}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Plus className="size-4" strokeWidth={1.75} />
            Novo cadastro
          </Link>
        </div>
      </div>

      {empresaFiltrada ? (
        <div className="flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-brand-800">
          <span>
            Mostrando apenas estabelecimentos de <strong>{empresaFiltrada.razaoSocial}</strong>.
          </span>
          <Link href="/estabelecimentos" className="flex items-center gap-1 font-medium hover:underline">
            <X className="size-3.5" strokeWidth={2} />
            Limpar
          </Link>
        </div>
      ) : null}

      <Panel titulo="Filtros">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" strokeWidth={1.75} />
            <Input
              value={busca}
              onChange={(e) => definirBusca(e.target.value)}
              placeholder="Buscar por nome fantasia, CNPJ ou empresa"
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
            <EstabelecimentosTable
              estabelecimentos={itens}
              empresaPorId={empresaPorId}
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

export default function EstabelecimentosPage() {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <EstabelecimentosPageConteudo />
    </Suspense>
  );
}
