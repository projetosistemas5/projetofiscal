import { AlertTriangle, CheckCircle2, Info } from "lucide-react";

type TipoAlert = "erro" | "sucesso" | "info";

const ESTILOS: Record<TipoAlert, { caixa: string; icone: React.ReactNode }> = {
  erro: { caixa: "border-red-200 bg-red-50 text-red-700", icone: <AlertTriangle className="size-4 shrink-0" strokeWidth={1.75} /> },
  sucesso: {
    caixa: "border-brand-200 bg-brand-50 text-brand-700",
    icone: <CheckCircle2 className="size-4 shrink-0" strokeWidth={1.75} />,
  },
  info: { caixa: "border-neutral-200 bg-neutral-50 text-neutral-600", icone: <Info className="size-4 shrink-0" strokeWidth={1.75} /> },
};

export function Alert({ tipo = "info", children }: { tipo?: TipoAlert; children: React.ReactNode }) {
  const estilo = ESTILOS[tipo];
  return (
    <div role={tipo === "erro" ? "alert" : "status"} className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${estilo.caixa}`}>
      {estilo.icone}
      <span>{children}</span>
    </div>
  );
}
