import type { DistribuicaoStatus } from "@/lib/types";
import { LABEL_STATUS } from "@/components/ui/Badge";

const COR_BARRA: Record<DistribuicaoStatus["status"], string> = {
  autorizado: "bg-brand-500",
  rejeitado: "bg-red-500",
  cancelado: "bg-neutral-400",
  erro_comunicacao: "bg-amber-500",
  situacao_desconhecida: "bg-purple-500",
  pendente_retorno: "bg-sky-500",
};

export function StatusDistribution({ dados }: { dados: DistribuicaoStatus[] }) {
  const total = dados.reduce((soma, item) => soma + item.total, 0);

  return (
    <ul className="space-y-3">
      {dados.map((item) => {
        const percentual = total === 0 ? 0 : Math.round((item.total / total) * 1000) / 10;
        return (
          <li key={item.status}>
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="text-neutral-700">{LABEL_STATUS[item.status]}</span>
              <span className="text-neutral-500">
                {item.total} <span className="text-neutral-400">({percentual}%)</span>
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
              <div className={`h-full rounded-full ${COR_BARRA[item.status]}`} style={{ width: `${percentual}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
