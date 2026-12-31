import { AlertCircle } from "lucide-react";
import type { RejeicaoResumo } from "@/lib/types";

export function RejeicoesRecentesList({ dados }: { dados: RejeicaoResumo[] }) {
  if (dados.length === 0) {
    return <p className="py-6 text-center text-sm text-neutral-500">Nenhuma rejeição recente.</p>;
  }

  return (
    <ul className="divide-y divide-neutral-100">
      {dados.map((rejeicao) => (
        <li key={rejeicao.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
          <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-red-50">
            <AlertCircle className="size-3.5 text-red-600" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-neutral-900">
              Código {rejeicao.codigo} <span className="font-normal text-neutral-500">· {rejeicao.motivo}</span>
            </p>
            <p className="mt-0.5 truncate text-xs text-neutral-500">{rejeicao.estabelecimento}</p>
          </div>
          <span className="shrink-0 text-xs text-neutral-400">{rejeicao.ocorridoEm}</span>
        </li>
      ))}
    </ul>
  );
}
