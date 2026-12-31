"use client";

import { useEffect, useMemo, useState } from "react";
import { ScrollText } from "lucide-react";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import { listarEstabelecimentos } from "@/lib/cadastros/estabelecimentosService";
import { listarSistemasComerciais } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { listarDocumentosFiscais, listarTodosEventosFiscais } from "@/lib/documentosFiscais/documentosFiscaisService";
import { construirEventosOperacionais, filtrarDocumentos, type FiltrosOperacionais } from "@/lib/documentosFiscais/calculos";
import { FiltrosOperacionaisBar } from "@/components/documentosFiscais/FiltrosOperacionaisBar";
import { EventosOperacionaisTable } from "@/components/documentosFiscais/EventosOperacionaisTable";
import { Panel } from "@/components/ui/Panel";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import type { DocumentoFiscal } from "@/lib/documentosFiscais/types";

const ITENS_POR_PAGINA = 15;

/**
 * "Eventos e Histórico" (seção 8 do Etapa 5). Reaproveita o item de
 * navegação "Cancelamentos" (ver decisão documentada em
 * RELATORIO_ETAPA_ADMIN_5.md) em vez de criar um novo item de menu -
 * deliberadamente também NÃO usa "Logs e eventos" (seção Sistema), porque a
 * própria Etapa 5 pede para não confundir eventos fiscais com logs técnicos
 * internos.
 */
export default function EventosEHistoricoPage() {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [estabelecimentos, setEstabelecimentos] = useState<Estabelecimento[] | null>(null);
  const [sistemas, setSistemas] = useState<SistemaComercial[] | null>(null);
  const [documentos, setDocumentos] = useState<DocumentoFiscal[] | null>(null);
  const [filtros, setFiltros] = useState<FiltrosOperacionais>({});
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    setEmpresas(listarEmpresas());
    setEstabelecimentos(listarEstabelecimentos());
    setSistemas(listarSistemasComerciais());
    setDocumentos(listarDocumentosFiscais());
  }, []);

  const nomeEmpresa = useMemo(() => {
    const mapa = new Map((empresas ?? []).map((e) => [e.id, e.razaoSocial]));
    return (id: string) => mapa.get(id) ?? id;
  }, [empresas]);
  const nomeEstabelecimento = useMemo(() => {
    const mapa = new Map((estabelecimentos ?? []).map((e) => [e.id, e.nomeFantasia]));
    return (id: string) => mapa.get(id) ?? id;
  }, [estabelecimentos]);
  const nomeSistemaComercial = useMemo(() => {
    const mapa = new Map((sistemas ?? []).map((s) => [s.id, s.nome]));
    return (id: string) => mapa.get(id) ?? id;
  }, [sistemas]);

  const eventos = useMemo(() => {
    if (!documentos) return [];
    const documentosFiltrados = filtrarDocumentos(documentos, filtros);
    const idsFiltrados = new Set(documentosFiltrados.map((d) => d.id));
    return construirEventosOperacionais(documentosFiltrados, listarTodosEventosFiscais()).filter((e) => idsFiltrados.has(e.documentoId));
  }, [documentos, filtros]);

  const totalPaginas = Math.max(1, Math.ceil(eventos.length / ITENS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const paginados = eventos.slice((paginaAtual - 1) * ITENS_POR_PAGINA, paginaAtual * ITENS_POR_PAGINA);

  if (empresas === null || estabelecimentos === null || sistemas === null || documentos === null) {
    return <div className="h-40" />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-neutral-900">Eventos e histórico</h1>
        <p className="text-sm text-neutral-500">
          Dados de demonstração. Entradas marcadas como &quot;reconstruído&quot; são marcos derivados do próprio
          documento, não linhas de uma tabela de eventos — o motor fiscal hoje só persiste eventos do tipo cancelamento.
        </p>
      </div>

      <FiltrosOperacionaisBar
        filtros={filtros}
        onMudar={(f) => {
          setFiltros(f);
          setPagina(1);
        }}
        empresas={empresas}
        estabelecimentos={estabelecimentos}
        sistemasComerciais={sistemas}
        camposVisiveis={{ busca: false, ambiente: false, sistemaComercial: true, status: true }}
      />

      <Panel titulo={`Eventos (${eventos.length})`}>
        {eventos.length === 0 ? (
          <EmptyState titulo="Nenhum evento encontrado" descricao="Ajuste os filtros de busca." icon={ScrollText} />
        ) : (
          <>
            <EventosOperacionaisTable
              eventos={paginados}
              nomeEmpresa={nomeEmpresa}
              nomeEstabelecimento={nomeEstabelecimento}
              nomeSistemaComercial={nomeSistemaComercial}
            />
            <Pagination pagina={paginaAtual} totalPaginas={totalPaginas} totalResultados={eventos.length} onMudarPagina={setPagina} />
          </>
        )}
      </Panel>
    </div>
  );
}
