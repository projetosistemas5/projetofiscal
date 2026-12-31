import type { ReactNode } from "react";

interface PanelProps {
  titulo: string;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Panel({ titulo, acao, children, className = "" }: PanelProps) {
  return (
    <section className={`rounded-xl border border-neutral-200 bg-white p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-900">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}
