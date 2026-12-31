import Link from "next/link";
import { AlertTriangle, HelpCircle } from "lucide-react";
import type { DocumentoFiscal } from "@/lib/documentosFiscais/types";
import { LABEL_TIPO_OCORRENCIA } from "@/lib/documentosFiscais/apresentacao";

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

interface FalhasOcorrenciasTableProps {
  documentos: DocumentoFiscal[];
  nomeEmpresa: (id: string) => string;
  nomeEstabelecimento: (id: string) => string;
  nomeSistemaComercial: (id: string) => string;
}

/**
 * Mostra só erro_comunicacao e situacao_desconhecida (ver ehOcorrencia em
 * apresentacao.ts) - rejeição fiscal é um desfecho normal e NÃO aparece
 * aqui, por decisão explícita da seção 7 ("sem tratar toda falha como
 * rejeição fiscal").
 */
export function FalhasOcorrenciasTable({
  documentos,
  nomeEmpresa,
  nomeEstabelecimento,
  nomeSistemaComercial,
}: FalhasOcorrenciasTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
            <th className="py-2 pr-4 font-medium">Tipo</th>
            <th className="py-2 pr-4 font-medium">Documento</th>
            <th className="py-2 pr-4 font-medium">Empresa / Estabelecimento</th>
            <th className="py-2 pr-4 font-medium">Sistema comercial</th>
            <th className="py-2 pr-4 font-medium">Ocorrido em</th>
            <th className="py-2 pr-4 font-medium">Tentativas</th>
            <th className="py-2 pr-0 font-medium" />
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {documentos.map((doc) => {
            const desconhecida = doc.status === "situacao_desconhecida";
            return (
              <tr key={doc.id}>
                <td className="py-2.5 pr-4">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      desconhecida ? "bg-purple-50 text-purple-700" : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {desconhecida ? <HelpCircle className="size-3.5" strokeWidth={1.75} /> : <AlertTriangle className="size-3.5" strokeWidth={1.75} />}
                    {LABEL_TIPO_OCORRENCIA[doc.status as "erro_comunicacao" | "situacao_desconhecida"]}
                  </span>
                </td>
                <td className="py-2.5 pr-4 font-mono text-xs text-neutral-600">
                  {doc.numero}/{doc.serie}
                </td>
                <td className="py-2.5 pr-4 text-neutral-700">
                  <p>{nomeEstabelecimento(doc.estabelecimentoId)}</p>
                  <p className="text-xs text-neutral-400">{nomeEmpresa(doc.empresaId)}</p>
                </td>
                <td className="py-2.5 pr-4 text-neutral-700">{nomeSistemaComercial(doc.sistemaComercialId)}</td>
                <td className="py-2.5 pr-4 text-neutral-500">{formatarDataHora(doc.atualizadoEm)}</td>
                <td className="py-2.5 pr-4 text-neutral-500">{doc.tentativasTransmissao}</td>
                <td className="py-2.5 pr-0 text-right">
                  <Link href={`/documentos/${doc.id}`} className="text-xs font-medium text-brand-600 hover:underline">
                    Ver detalhe
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
