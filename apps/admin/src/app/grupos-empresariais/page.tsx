"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, RotateCcw, Network } from "lucide-react";
import type { GrupoEmpresarial } from "@/lib/gruposEmpresariais/types";
import {
  listarGrupos,
  contarIntegrantes,
  restaurarGruposDemonstracao,
} from "@/lib/gruposEmpresariais/gruposEmpresariaisService";
import { buscarEstabelecimentoPorId } from "@/lib/cadastros/estabelecimentosService";
import { useListaFiltrada } from "@/lib/hooks/useListaFiltrada";
import { Panel } from "@/components/ui/Panel";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { GruposTable } from "@/components/gruposEmpresariais/GruposTable";
import { CriarGrupoModal } from "@/components/gruposEmpresariais/CriarGrupoModal";
import { useToast } from "@/components/ui/ToastProvider";

export default function GruposEmpresariaisPage() {
  const router = useRouter();
  const [grupos, setGrupos] = useState<GrupoEmpresarial[] | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const { notificarSucesso } = useToast();

  useEffect(() => {
    setGrupos(listarGrupos());
  }, []);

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
  } = useListaFiltrada<GrupoEmpresarial>({
    itens: grupos ?? [],
    camposBusca: (g) => [g.nome, g.descricao ?? ""],
    filtros: {
      situacao: (g, valor) => g.situacao === valor,
    },
    ordenacaoPadrao: { campo: "nome", direcao: "asc" },
    comparadores: {
      nome: (a, b) => a.nome.localeCompare(b.nome, "pt-BR"),
      integrantes: (a, b) => contarIntegrantes(a.id) - contarIntegrantes(b.id),
      situacao: (a, b) => a.situacao.localeCompare(b.situacao),
      criadoEm: (a, b) => a.criadoEm.localeCompare(b.criadoEm),
    },
  });

  const buscarControladora = useMemo(
    () => (grupoId: string) => {
      const grupo = (grupos ?? []).find((g) => g.id === grupoId);
      return grupo?.estabelecimentoControladorId ? buscarEstabelecimentoPorId(grupo.estabelecimentoControladorId) : null;
    },
    [grupos],
  );

  function handleRestaurar() {
    setGrupos(restaurarGruposDemonstracao());
    notificarSucesso("Dados de demonstração de grupos empresariais restaurados.");
  }

  if (grupos === null) {
    return <div className="h-40" />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-neutral-900">Grupos empresariais</h1>
          <p className="text-sm text-neutral-500">
            Estrutura opcional para organizar estabelecimentos de um mesmo grupo econômico — sem efeito em dados fiscais ou autorizações.
          </p>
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
          <button
            type="button"
            onClick={() => setModalAberto(true)}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Plus className="size-4" strokeWidth={1.75} />
            Novo grupo
          </button>
        </div>
      </div>

      <Panel titulo="Filtros">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" strokeWidth={1.75} />
            <Input
              value={busca}
              onChange={(e) => definirBusca(e.target.value)}
              placeholder="Buscar por nome ou descrição"
              className="pl-9"
            />
          </div>
          <Select value={valoresFiltro.situacao ?? ""} onChange={(e) => definirFiltro("situacao", e.target.value)}>
            <option value="">Todas as situações</option>
            <option value="ativo">Ativos</option>
            <option value="arquivado">Arquivados</option>
          </Select>
        </div>
      </Panel>

      <Panel titulo={`Grupos cadastrados (${totalResultados})`}>
        {totalResultados === 0 ? (
          <EmptyState
            titulo="Nenhum grupo encontrado"
            descricao='Ajuste os filtros ou crie um grupo clicando em "Novo grupo".'
            icon={Network}
          />
        ) : (
          <>
            <GruposTable
              grupos={itens}
              contarIntegrantes={contarIntegrantes}
              buscarControladora={buscarControladora}
              ordenacao={ordenacao}
              onOrdenar={alternarOrdenacao}
            />
            <Pagination pagina={pagina} totalPaginas={totalPaginas} totalResultados={totalResultados} onMudarPagina={definirPagina} />
          </>
        )}
      </Panel>

      <CriarGrupoModal
        aberto={modalAberto}
        onFechar={() => setModalAberto(false)}
        onCriado={(grupo) => router.push(`/grupos-empresariais/${grupo.id}`)}
      />
    </div>
  );
}
