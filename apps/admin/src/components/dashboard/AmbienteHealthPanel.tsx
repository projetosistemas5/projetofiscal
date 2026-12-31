import type { IndicadorSaude } from "@/lib/types";

const ESTILO_PONTO: Record<IndicadorSaude["estado"], string> = {
  operacional: "bg-brand-500",
  atencao: "bg-amber-500",
  indisponivel: "bg-red-500",
};

export function AmbienteHealthPanel({ dados }: { dados: IndicadorSaude[] }) {
  return (
    <ul className="space-y-4">
      {dados.map((indicador) => (
        <li key={indicador.label} className="flex items-start gap-3">
          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${ESTILO_PONTO[indicador.estado]}`} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-neutral-900">{indicador.label}</p>
            <p className="mt-0.5 text-xs text-neutral-500">{indicador.detalhe}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
