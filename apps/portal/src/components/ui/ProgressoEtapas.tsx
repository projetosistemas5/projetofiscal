/**
 * 3 macro-etapas (Identidade / Configuração / Conclusão), nao 6 telas lineares: certificado e
 * CSC sao secoes independentes dentro da etapa "Configuração" (ver FluxoConfiguracao.tsx para a
 * justificativa - uma sessao reaberta pode ja ter um dos dois preenchido, e forcar uma sequencia
 * rigida so atrapalharia nesse caso).
 */
const ETAPAS = ["Identidade", "Configuração", "Conclusão"] as const;

export function ProgressoEtapas({ etapaAtual }: { etapaAtual: 1 | 2 | 3 }) {
  return (
    <ol className="mb-6 flex items-center gap-1.5 sm:gap-2" aria-label="Progresso da configuração fiscal">
      {ETAPAS.map((etapa, indice) => {
        const numero = indice + 1;
        const concluida = numero < etapaAtual;
        const atual = numero === etapaAtual;
        return (
          <li key={etapa} className="flex flex-1 items-center gap-1.5 sm:gap-2 last:flex-none">
            <span
              className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                concluida ? "bg-brand-600 text-white" : atual ? "bg-graphite-900 text-white" : "bg-neutral-100 text-neutral-400"
              }`}
              aria-current={atual ? "step" : undefined}
            >
              {numero}
            </span>
            <span className={`text-xs font-medium ${atual ? "text-neutral-900" : "text-neutral-400"}`}>{etapa}</span>
            {indice < ETAPAS.length - 1 && <span className="h-px flex-1 bg-neutral-200" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
