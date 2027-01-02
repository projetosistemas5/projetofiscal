type TomBadge = "neutro" | "sucesso" | "alerta" | "erro";

const ESTILOS: Record<TomBadge, string> = {
  neutro: "bg-neutral-100 text-neutral-600 ring-1 ring-inset ring-neutral-200",
  sucesso: "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200",
  alerta: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  erro: "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200",
};

export function Badge({ tom = "neutro", children }: { tom?: TomBadge; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${ESTILOS[tom]}`}>
      {children}
    </span>
  );
}
