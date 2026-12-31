"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FileX2 } from "lucide-react";
import { buscarEmpresaPorId } from "@/lib/cadastros/empresasService";
import { buscarEstabelecimentoPorId } from "@/lib/cadastros/estabelecimentosService";
import { buscarSistemaComercialPorId } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import {
  buscarDocumentoFiscalPorId,
  listarEventosFiscaisPorDocumento,
  listarTentativasPorDocumento,
} from "@/lib/documentosFiscais/documentosFiscaisService";
import { construirLinhaDoTempo } from "@/lib/documentosFiscais/calculos";
import { descreverSituacao } from "@/lib/documentosFiscais/apresentacao";
import { LABEL_AMBIENTE_FISCAL } from "@/lib/cadastros/types";
import { Panel } from "@/components/ui/Panel";
import { BadgeStatus } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinhaDoTempoDocumento } from "@/components/documentosFiscais/LinhaDoTempoDocumento";
import { InformacoesTecnicasPanel } from "@/components/documentosFiscais/InformacoesTecnicasPanel";
import { XmlViewerPanel } from "@/components/documentosFiscais/XmlViewerPanel";
import type { DocumentoFiscal } from "@/lib/documentosFiscais/types";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-sm text-neutral-900">{valor || "—"}</p>
    </div>
  );
}

export default function DocumentoFiscalDetalhePage() {
  const { id } = useParams<{ id: string }>();

  const [documento, setDocumento] = useState<DocumentoFiscal | null | undefined>(undefined);
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [estabelecimento, setEstabelecimento] = useState<Estabelecimento | null>(null);
  const [sistema, setSistema] = useState<SistemaComercial | null>(null);

  useEffect(() => {
    const doc = buscarDocumentoFiscalPorId(id);
    setDocumento(doc);
    if (doc) {
      setEmpresa(buscarEmpresaPorId(doc.empresaId));
      setEstabelecimento(buscarEstabelecimentoPorId(doc.estabelecimentoId));
      setSistema(buscarSistemaComercialPorId(doc.sistemaComercialId));
    }
  }, [id]);

  const passos = useMemo(() => {
    if (!documento) return [];
    const tentativas = listarTentativasPorDocumento(documento.id);
    const eventos = listarEventosFiscaisPorDocumento(documento.id);
    return construirLinhaDoTempo(documento, tentativas, eventos);
  }, [documento]);

  if (documento === undefined) return <div className="h-40" />;

  if (documento === null) {
    return (
      <EmptyState
        titulo="Documento não encontrado"
        descricao="Verifique se o identificador do documento está correto."
        icon={FileX2}
      />
    );
  }

  return (
    <div className="space-y-5">
      <Link href="/documentos" className="flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-700">
        <ArrowLeft className="size-4" strokeWidth={1.75} />
        Voltar para Documentos fiscais
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-neutral-900">
            Documento nº {documento.numero}, série {documento.serie}
          </h1>
          <p className="text-sm text-neutral-500">Modelo {documento.modelo} (NFC-e) — dados de demonstração.</p>
        </div>
        <BadgeStatus status={documento.status} />
      </div>

      <Panel titulo="Situação">
        <p className="text-sm text-neutral-700">{descreverSituacao(documento)}</p>
      </Panel>

      <Panel titulo="Identificação">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Campo label="Empresa" valor={empresa?.razaoSocial ?? "—"} />
          <Campo label="Estabelecimento" valor={estabelecimento?.nomeFantasia ?? "—"} />
          <Campo label="Sistema comercial de origem" valor={sistema?.nome ?? "—"} />
          <Campo label="Ambiente" valor={LABEL_AMBIENTE_FISCAL[documento.ambiente]} />
          <Campo label="Chave de acesso" valor={documento.chaveAcesso ?? "—"} />
          <Campo
            label="Data/hora da solicitação"
            valor={new Date(documento.solicitadoEm).toLocaleString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          />
        </div>
      </Panel>

      <Panel titulo="Histórico de processamento">
        <LinhaDoTempoDocumento passos={passos} />
      </Panel>

      <Panel titulo="Informações técnicas">
        <InformacoesTecnicasPanel documento={documento} />
      </Panel>

      <Panel titulo="Visualização de XML">
        <XmlViewerPanel temXmlGerado={documento.xmlGerado} temXmlAssinado={documento.xmlAssinado} />
      </Panel>
    </div>
  );
}
