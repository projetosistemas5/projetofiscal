"use client";

import { useMemo, useState } from "react";

type Direcao = "asc" | "desc";

interface OpcoesListaFiltrada<T> {
  itens: T[];
  /** Campos considerados pela busca textual livre. */
  camposBusca: (item: T) => string[];
  /** Filtros adicionais (ex.: situação, UF) - cada um compara um valor selecionado contra um campo do item. */
  filtros?: Record<string, (item: T, valorSelecionado: string) => boolean>;
  ordenacaoPadrao: { campo: string; direcao: Direcao };
  comparadores: Record<string, (a: T, b: T) => number>;
  itensPorPagina?: number;
}

/**
 * Hook generico de busca + filtros + ordenacao + paginacao client-side,
 * reutilizado pelas listagens de Empresas e Estabelecimentos (Etapa 2) -
 * evita duplicar a mesma logica nas duas telas, que sao estruturalmente
 * identicas nesse aspecto.
 */
export function useListaFiltrada<T>({
  itens,
  camposBusca,
  filtros = {},
  ordenacaoPadrao,
  comparadores,
  itensPorPagina = 10,
}: OpcoesListaFiltrada<T>) {
  const [busca, setBusca] = useState("");
  const [valoresFiltro, setValoresFiltro] = useState<Record<string, string>>({});
  const [ordenacao, setOrdenacao] = useState(ordenacaoPadrao);
  const [pagina, setPagina] = useState(1);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return itens.filter((item) => {
      if (termo && !camposBusca(item).some((campo) => campo.toLowerCase().includes(termo))) {
        return false;
      }
      for (const [chave, valor] of Object.entries(valoresFiltro)) {
        if (!valor) continue;
        const condicao = filtros[chave];
        if (condicao && !condicao(item, valor)) return false;
      }
      return true;
    });
  }, [itens, busca, valoresFiltro, camposBusca, filtros]);

  const ordenados = useMemo(() => {
    const comparador = comparadores[ordenacao.campo];
    if (!comparador) return filtrados;
    const copia = [...filtrados].sort(comparador);
    return ordenacao.direcao === "asc" ? copia : copia.reverse();
  }, [filtrados, ordenacao, comparadores]);

  const totalPaginas = Math.max(1, Math.ceil(ordenados.length / itensPorPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const paginados = useMemo(
    () => ordenados.slice((paginaAtual - 1) * itensPorPagina, paginaAtual * itensPorPagina),
    [ordenados, paginaAtual, itensPorPagina],
  );

  function definirFiltro(chave: string, valor: string) {
    setValoresFiltro((atual) => ({ ...atual, [chave]: valor }));
    setPagina(1);
  }

  function alternarOrdenacao(campo: string) {
    setOrdenacao((atual) =>
      atual.campo === campo ? { campo, direcao: atual.direcao === "asc" ? "desc" : "asc" } : { campo, direcao: "asc" },
    );
  }

  return {
    busca,
    definirBusca: (valor: string) => {
      setBusca(valor);
      setPagina(1);
    },
    valoresFiltro,
    definirFiltro,
    ordenacao,
    alternarOrdenacao,
    pagina: paginaAtual,
    definirPagina: setPagina,
    totalPaginas,
    totalResultados: ordenados.length,
    itens: paginados,
  };
}
