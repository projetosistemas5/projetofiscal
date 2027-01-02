import type { ReactNode } from "react";

interface CardProps {
  titulo?: string;
  descricao?: string;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({ titulo, descricao, acao, children, className = "" }: CardProps) {
  return (
    <section className={`rounded-xl border border-neutral-200 bg-white p-5 sm:p-6 ${className}`}>
      {(titulo || acao) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {titulo && <h2 className="text-sm font-semibold text-neutral-900">{titulo}</h2>}
            {descricao && <p className="mt-1 text-xs text-neutral-500">{descricao}</p>}
          </div>
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}
