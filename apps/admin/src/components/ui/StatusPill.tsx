export type TomStatusPill = "sucesso" | "atencao" | "erro" | "neutro";

const ESTILOS: Record<TomStatusPill, string> = {
  sucesso: "bg-brand-50 text-brand-700 ring-brand-200",
  atencao: "bg-amber-50 text-amber-700 ring-amber-200",
  erro: "bg-red-50 text-red-700 ring-red-200",
  neutro: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

const PONTOS: Record<TomStatusPill, string> = {
  sucesso: "bg-brand-500",
  atencao: "bg-amber-500",
  erro: "bg-red-500",
  neutro: "bg-neutral-400",
};

/** Pill de situacao generico (Etapa 3) - usado pelos varios tipos de "situacao" de configuracao fiscal (certificado, CSC, serie, resumo geral). */
export function StatusPill({ label, tom }: { label: string; tom: TomStatusPill }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${ESTILOS[tom]}`}>
      <span className={`size-1.5 rounded-full ${PONTOS[tom]}`} />
      {label}
    </span>
  );
}
