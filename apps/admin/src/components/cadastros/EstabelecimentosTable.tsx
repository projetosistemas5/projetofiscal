import Link from "next/link";
import { Eye, Pencil, ArrowUpDown } from "lucide-react";
import type { Estabelecimento, Empresa } from "@/lib/cadastros/types";
import { LABEL_AMBIENTE_FISCAL, LABEL_REGIME_TRIBUTARIO } from "@/lib/cadastros/types";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";

interface ColunaOrdenavel {
  campo: string;
  label: string;
}

const COLUNAS: ColunaOrdenavel[] = [
  { campo: "nomeFantasia", label: "Nome fantasia" },
  { campo: "cnpj", label: "CNPJ" },
  { campo: "empresa", label: "Empresa vinculada" },
  { campo: "inscricaoEstadual", label: "Inscrição estadual" },
  { campo: "ufEmissao", label: "UF" },
  { campo: "ambiente", label: "Ambiente fiscal" },
  { campo: "situacao", label: "Situação" },
];

interface EstabelecimentosTableProps {
  estabelecimentos: Estabelecimento[];
  empresaPorId: (empresaId: string) => Empresa | undefined;
  ordenacao: { campo: string; direcao: "asc" | "desc" };
  onOrdenar: (campo: string) => void;
}

export function EstabelecimentosTable({
  estabelecimentos,
  empresaPorId,
  ordenacao,
  onOrdenar,
}: EstabelecimentosTableProps) {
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
          {estabelecimentos.map((estabelecimento) => {
            const empresa = empresaPorId(estabelecimento.empresaId);
            return (
              <tr key={estabelecimento.id}>
                <td className="py-2.5 pr-4 font-medium text-neutral-900">{estabelecimento.nomeFantasia}</td>
                <td className="py-2.5 pr-4 font-mono text-xs text-neutral-600">
                  {formatarCnpj(estabelecimento.cnpj)}
                </td>
                <td className="py-2.5 pr-4">
                  {empresa ? (
                    <Link href={`/empresas/${empresa.id}`} className="text-brand-700 hover:underline">
                      {empresa.nomeFantasia}
                    </Link>
                  ) : (
                    <span className="text-neutral-400">—</span>
                  )}
                </td>
                <td className="py-2.5 pr-4 text-neutral-600">{estabelecimento.inscricaoEstadual}</td>
                <td className="py-2.5 pr-4 text-neutral-600">{estabelecimento.ufEmissao}</td>
                <td className="py-2.5 pr-4 text-neutral-600">
                  <div className="flex flex-col">
                    <span>{LABEL_AMBIENTE_FISCAL[estabelecimento.ambiente]}</span>
                    <span className="text-xs text-neutral-400">
                      {LABEL_REGIME_TRIBUTARIO[estabelecimento.regimeTributario]}
                    </span>
                  </div>
                </td>
                <td className="py-2.5 pr-4">
                  <BadgeSituacao situacao={estabelecimento.situacao} />
                </td>
                <td className="py-2.5 pr-0">
                  <div className="flex items-center justify-end gap-1">
                    <Link
                      href={`/estabelecimentos/${estabelecimento.id}`}
                      title="Visualizar"
                      className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <Eye className="size-4" strokeWidth={1.75} />
                    </Link>
                    <Link
                      href={`/estabelecimentos/${estabelecimento.id}/editar`}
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
