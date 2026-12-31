"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import { listarEstabelecimentos } from "@/lib/cadastros/estabelecimentosService";
import { listarSistemasComerciais } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { listarDocumentosFiscais } from "@/lib/documentosFiscais/documentosFiscaisService";
import { ehOcorrencia } from "@/lib/documentosFiscais/apresentacao";
import { filtrarDocumentos, type FiltrosOperacionais } from "@/lib/documentosFiscais/calculos";
import { FiltrosOperacionaisBar } from "@/components/documentosFiscais/FiltrosOperacionaisBar";
import { FalhasOcorrenciasTable } from "@/components/documentosFiscais/FalhasOcorrenciasTable";
import { Panel } from "@/components/ui/Panel";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import type { DocumentoFiscal } from "@/lib/documentosFiscais/types";

export default function FalhasEOcorrenciasPage() {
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

  const ocorrencias = useMemo(() => {
    if (!documentos) return [];
    return filtrarDocumentos(documentos, filtros)
      .filter(ehOcorrencia)
      .sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
  }, [documentos, filtros]);

  if (empresas === null || estabelecimentos === null || sistemas === null || documentos === null) {
    return <div className="h-40" />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-neutral-900">Falhas e ocorrências</h1>
        <p className="text-sm text-neutral-500">Dados de demonstração — ações desta tela são apenas informativas.</p>
      </div>

      <div className="rounded-lg border border-purple-200 bg-purple-50 px-4 py-3 text-sm text-purple-800">
        <strong>Situação desconhecida</strong> não significa que a emissão falhou, nem que é seguro reemitir sem antes
        consultar a situação real do documento junto ao ambiente. Nenhuma ação de reenvio, reemissão ou alteração de status
        é executada por este painel nesta etapa.
      </div>

      <FiltrosOperacionaisBar
        filtros={filtros}
        onMudar={setFiltros}
        empresas={empresas}
        estabelecimentos={estabelecimentos}
        sistemasComerciais={sistemas}
        camposVisiveis={{ busca: false, status: false }}
      />

      <Panel titulo={`Ocorrências (${ocorrencias.length})`}>
        {ocorrencias.length === 0 ? (
          <EmptyState titulo="Nenhuma ocorrência encontrada" descricao="Ajuste os filtros de busca." icon={AlertTriangle} />
        ) : (
          <FalhasOcorrenciasTable
            documentos={ocorrencias}
            nomeEmpresa={nomeEmpresa}
            nomeEstabelecimento={nomeEstabelecimento}
            nomeSistemaComercial={nomeSistemaComercial}
          />
        )}
      </Panel>
    </div>
  );
}
