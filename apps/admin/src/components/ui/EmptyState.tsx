import type { LucideIcon } from "lucide-react";
import { Construction } from "lucide-react";

interface EmptyStateProps {
  titulo: string;
  descricao?: string;
  icon?: LucideIcon;
}

/**
 * Tela-placeholder reutilizada por toda rota do menu ainda nao implementada
 * (Etapa 1 do painel administrativo - pedido secao 4: "Nao e necessario
 * implementar todas as telas nesta etapa").
 */
export function EmptyState({ titulo, descricao, icon: Icon = Construction }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white px-6 py-20 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-brand-50">
        <Icon className="size-6 text-brand-600" strokeWidth={1.75} />
      </div>
      <h2 className="mt-4 text-base font-semibold text-neutral-900">{titulo}</h2>
      <p className="mt-1.5 max-w-sm text-sm text-neutral-500">
        {descricao ?? "Esta tela será desenvolvida em uma etapa futura do painel administrativo."}
      </p>
    </div>
  );
}
