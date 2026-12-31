import Link from "next/link";
import { Eye, Pencil, Store, ArrowUpDown } from "lucide-react";
import type { Empresa } from "@/lib/cadastros/types";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR");
}

interface ColunaOrdenavel {
  campo: string;
  label: string;
}

const COLUNAS: ColunaOrdenavel[] = [
  { campo: "razaoSocial", label: "Nome empresarial" },
  { campo: "cnpj", label: "CNPJ" },
  { campo: "situacao", label: "Situação" },
  { campo: "estabelecimentos", label: "Estabelecimentos" },
  { campo: "criadoEm", label: "Cadastro" },
];

interface EmpresasTableProps {
  empresas: Empresa[];
  contarEstabelecimentos: (empresaId: string) => number;
  ordenacao: { campo: string; direcao: "asc" | "desc" };
  onOrdenar: (campo: string) => void;
}

export function EmpresasTable({ empresas, contarEstabelecimentos, ordenacao, onOrdenar }: EmpresasTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
            {COLUNAS.map((coluna) => (
              <th key={coluna.campo} className="py-2 pr-4 font-medium">
                <button
                  type="button"
                  onClick={() => onOrdenar(coluna.campo)}
                  className="flex items-center gap-1 hover:text-neutral-800"
                >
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
          {empresas.map((empresa) => {
            const totalEstabelecimentos = contarEstabelecimentos(empresa.id);
            return (
              <tr key={empresa.id}>
                <td className="py-2.5 pr-4">
                  <p className="font-medium text-neutral-900">{empresa.razaoSocial}</p>
                  <p className="text-xs text-neutral-500">{empresa.nomeFantasia}</p>
                </td>
                <td className="py-2.5 pr-4 font-mono text-xs text-neutral-600">{formatarCnpj(empresa.cnpj)}</td>
                <td className="py-2.5 pr-4">
                  <BadgeSituacao situacao={empresa.situacao} />
                </td>
                <td className="py-2.5 pr-4 text-neutral-700">{totalEstabelecimentos}</td>
                <td className="py-2.5 pr-4 text-neutral-500">{formatarData(empresa.criadoEm)}</td>
                <td className="py-2.5 pr-0">
                  <div className="flex items-center justify-end gap-1">
                    <Link
                      href={`/empresas/${empresa.id}`}
                      title="Visualizar"
                      className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <Eye className="size-4" strokeWidth={1.75} />
                    </Link>
                    <Link
                      href={`/empresas/${empresa.id}/editar`}
                      title="Editar"
                      className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <Pencil className="size-4" strokeWidth={1.75} />
                    </Link>
                    <Link
                      href={`/estabelecimentos?empresaId=${empresa.id}`}
                      title="Acessar estabelecimentos"
                      className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <Store className="size-4" strokeWidth={1.75} />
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
