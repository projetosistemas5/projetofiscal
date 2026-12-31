"use client";

import { useEffect, useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import { listarEstabelecimentos } from "@/lib/cadastros/estabelecimentosService";
import { listarSistemasComerciais } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { listarDocumentosFiscais } from "@/lib/documentosFiscais/documentosFiscaisService";
import { filtrarDocumentos, type FiltrosOperacionais } from "@/lib/documentosFiscais/calculos";
import { FiltrosOperacionaisBar } from "@/components/documentosFiscais/FiltrosOperacionaisBar";
import { DocumentosFiscaisTable } from "@/components/documentosFiscais/DocumentosFiscaisTable";
import { Panel } from "@/components/ui/Panel";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import type { DocumentoFiscal } from "@/lib/documentosFiscais/types";

const ITENS_POR_PAGINA = 10;

export default function DocumentosFiscaisPage() {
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

  const filtrados = useMemo(() => {
    if (!documentos) return [];
    return filtrarDocumentos(documentos, filtros).sort((a, b) => b.solicitadoEm.localeCompare(a.solicitadoEm));
  }, [documentos, filtros]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / ITENS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const paginados = filtrados.slice((paginaAtual - 1) * ITENS_POR_PAGINA, paginaAtual * ITENS_POR_PAGINA);

  if (empresas === null || estabelecimentos === null || sistemas === null || documentos === null) {
    return <div className="h-40" />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-neutral-900">Documentos fiscais</h1>
        <p className="text-sm text-neutral-500">
          Dados de demonstração — este painel ainda não está conectado ao motor fiscal real.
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
      />

      <Panel titulo={`Documentos (${filtrados.length})`}>
        {filtrados.length === 0 ? (
          <EmptyState titulo="Nenhum documento encontrado" descricao="Ajuste os filtros de busca." icon={FileText} />
        ) : (
          <>
            <DocumentosFiscaisTable
              documentos={paginados}
              nomeEmpresa={nomeEmpresa}
              nomeEstabelecimento={nomeEstabelecimento}
              nomeSistemaComercial={nomeSistemaComercial}
            />
            <Pagination pagina={paginaAtual} totalPaginas={totalPaginas} totalResultados={filtrados.length} onMudarPagina={setPagina} />
          </>
        )}
      </Panel>
    </div>
  );
}
