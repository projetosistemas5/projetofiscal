import Link from "next/link";
import { Eye, Pencil, ArrowUpDown } from "lucide-react";
import type { Empresa } from "@/lib/cadastros/types";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import { LABEL_AMBIENTE_PERMITIDO_SISTEMA } from "@/lib/sistemasComerciais/types";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";

function formatarData(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("pt-BR") : "—";
}

interface ColunaOrdenavel {
  campo: string;
  label: string;
}

const COLUNAS: ColunaOrdenavel[] = [
  { campo: "nome", label: "Sistema" },
  { campo: "empresa", label: "Empresa responsável" },
  { campo: "situacao", label: "Situação" },
  { campo: "ambiente", label: "Ambiente" },
  { campo: "criadoEm", label: "Cadastro" },
  { campo: "ultimaAtividadeEm", label: "Última atividade" },
];

interface SistemasComerciaisTableProps {
  sistemas: SistemaComercial[];
  empresaPorId: (empresaId: string) => Empresa | undefined;
  ordenacao: { campo: string; direcao: "asc" | "desc" };
  onOrdenar: (campo: string) => void;
}

export function SistemasComerciaisTable({ sistemas, empresaPorId, ordenacao, onOrdenar }: SistemasComerciaisTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
            {COLUNAS.map((coluna) => (
              <th key={coluna.campo} className="py-2 pr-4 font-medium">
                <button type="button" onClick={() => onOrdenar(coluna.campo)} className="flex items-center gap-1 hover:text-neutral-800">
                  {coluna.label}
                  <ArrowUpDown className={`size-3 ${ordenacao.campo === coluna.campo ? "text-brand-600" : "text-neutral-300"}`} strokeWidth={2} />
                </button>
              </th>
            ))}
            <th className="py-2 pr-0 text-right font-medium">Ações</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {sistemas.map((sistema) => {
            const empresa = empresaPorId(sistema.empresaId);
            return (
              <tr key={sistema.id}>
                <td className="py-2.5 pr-4">
                  <p className="font-medium text-neutral-900">{sistema.nome}</p>
                  <p className="font-mono text-xs text-neutral-500">{sistema.identificadorInterno}</p>
                </td>
                <td className="py-2.5 pr-4 text-neutral-700">{empresa ? empresa.razaoSocial : "—"}</td>
                <td className="py-2.5 pr-4">
                  <BadgeSituacao situacao={sistema.situacao} />
                </td>
                <td className="py-2.5 pr-4 text-neutral-600">{LABEL_AMBIENTE_PERMITIDO_SISTEMA[sistema.ambientePermitido]}</td>
                <td className="py-2.5 pr-4 text-neutral-500">{formatarData(sistema.criadoEm)}</td>
                <td className="py-2.5 pr-4 text-neutral-500">{formatarData(sistema.ultimaAtividadeEm)}</td>
                <td className="py-2.5 pr-0">
                  <div className="flex items-center justify-end gap-1">
                    <Link
                      href={`/sistemas-integrados/${sistema.id}`}
                      title="Visualizar"
                      className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <Eye className="size-4" strokeWidth={1.75} />
                    </Link>
                    <Link
                      href={`/sistemas-integrados/${sistema.id}/editar`}
                      title="Editar"
                      className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <Pencil className="size-4" strokeWidth={1.75} />
                    </Link>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
