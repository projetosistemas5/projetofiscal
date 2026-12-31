import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { DocumentoFiscal } from "@/lib/documentosFiscais/types";
import { ehOcorrencia } from "@/lib/documentosFiscais/apresentacao";
import { BadgeStatus } from "@/components/ui/Badge";
import { LABEL_AMBIENTE_FISCAL } from "@/lib/cadastros/types";

function truncarChave(chave: string | null): string {
  if (!chave) return "—";
  return `${chave.slice(0, 8)}…${chave.slice(-6)}`;
}

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

interface DocumentosFiscaisTableProps {
  documentos: DocumentoFiscal[];
  nomeEmpresa: (id: string) => string;
  nomeEstabelecimento: (id: string) => string;
  nomeSistemaComercial: (id: string) => string;
}

export function DocumentosFiscaisTable({
  documentos,
  nomeEmpresa,
  nomeEstabelecimento,
  nomeSistemaComercial,
}: DocumentosFiscaisTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
            <th className="py-2 pr-4 font-medium">Número/série</th>
            <th className="py-2 pr-4 font-medium">Empresa / Estabelecimento</th>
            <th className="py-2 pr-4 font-medium">Sistema comercial</th>
            <th className="py-2 pr-4 font-medium">Ambiente</th>
            <th className="py-2 pr-4 font-medium">Solicitado em</th>
            <th className="py-2 pr-4 font-medium">Situação</th>
            <th className="py-2 pr-0 font-medium" />
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {documentos.map((doc) => (
            <tr key={doc.id} className={ehOcorrencia(doc) ? "bg-amber-50/40" : undefined}>
              <td className="py-2.5 pr-4">
                <p className="font-mono text-xs text-neutral-700">
                  {doc.numero}/{doc.serie}
                </p>
                <p className="font-mono text-[11px] text-neutral-400">{truncarChave(doc.chaveAcesso)}</p>
              </td>
              <td className="py-2.5 pr-4 text-neutral-700">
                <p>{nomeEstabelecimento(doc.estabelecimentoId)}</p>
                <p className="text-xs text-neutral-400">{nomeEmpresa(doc.empresaId)}</p>
              </td>
              <td className="py-2.5 pr-4 text-neutral-700">{nomeSistemaComercial(doc.sistemaComercialId)}</td>
              <td className="py-2.5 pr-4 text-neutral-500">{LABEL_AMBIENTE_FISCAL[doc.ambiente]}</td>
              <td className="py-2.5 pr-4 text-neutral-500">{formatarDataHora(doc.solicitadoEm)}</td>
              <td className="py-2.5 pr-4">
                <BadgeStatus status={doc.status} />
              </td>
              <td className="py-2.5 pr-0 text-right">
                <Link
                  href={`/documentos/${doc.id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                >
                  Ver detalhe
                  <ChevronRight className="size-3.5" strokeWidth={2} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
