import Link from "next/link";
import { Eye, Pencil, ArrowUpDown } from "lucide-react";
import type { GrupoEmpresarial } from "@/lib/gruposEmpresariais/types";
import type { Estabelecimento } from "@/lib/cadastros/types";
import { StatusPill } from "@/components/ui/StatusPill";

interface ColunaOrdenavel {
  campo: string;
  label: string;
}

const COLUNAS: ColunaOrdenavel[] = [
  { campo: "nome", label: "Grupo" },
  { campo: "integrantes", label: "Estabelecimentos" },
  { campo: "situacao", label: "Situação" },
  { campo: "criadoEm", label: "Criado em" },
];

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR");
}

interface GruposTableProps {
  grupos: GrupoEmpresarial[];
  contarIntegrantes: (grupoId: string) => number;
  buscarControladora: (grupoId: string) => Estabelecimento | null;
  ordenacao: { campo: string; direcao: "asc" | "desc" };
  onOrdenar: (campo: string) => void;
}

export function GruposTable({ grupos, contarIntegrantes, buscarControladora, ordenacao, onOrdenar }: GruposTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
            {COLUNAS.map((coluna) => (
              <th key={coluna.campo} className="py-2 pr-4 font-medium">
                <button type="button" onClick={() => onOrdenar(coluna.campo)} className="flex items-center gap-1 hover:text-neutral-800">
                  {coluna.label}
                  <ArrowUpDown
                    className={`size-3 ${ordenacao.campo === coluna.campo ? "text-brand-600" : "text-neutral-300"}`}
                    strokeWidth={2}
                  />
                </button>
              </th>
            ))}
            <th className="py-2 pr-0 text-right font-medium">Ações</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {grupos.map((grupo) => {
            const controladora = buscarControladora(grupo.id);
            return (
              <tr key={grupo.id}>
                <td className="py-2.5 pr-4">
                  <p className="font-medium text-neutral-900">{grupo.nome}</p>
                  <p className="text-xs text-neutral-500">
                    {controladora ? `Controladora: ${controladora.nomeFantasia}` : "Sem controladora definida"}
                  </p>
                </td>
                <td className="py-2.5 pr-4 text-neutral-700">{contarIntegrantes(grupo.id)}</td>
                <td className="py-2.5 pr-4">
                  <StatusPill label={grupo.situacao === "ativo" ? "Ativo" : "Arquivado"} tom={grupo.situacao === "ativo" ? "sucesso" : "neutro"} />
                </td>
                <td className="py-2.5 pr-4 text-neutral-500">{formatarData(grupo.criadoEm)}</td>
                <td className="py-2.5 pr-0">
                  <div className="flex items-center justify-end gap-1">
                    <Link
                      href={`/grupos-empresariais/${grupo.id}`}
                      title="Visualizar"
                      className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <Eye className="size-4" strokeWidth={1.75} />
                    </Link>
                    <Link
                      href={`/grupos-empresariais/${grupo.id}/editar`}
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
