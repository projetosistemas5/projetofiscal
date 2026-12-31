import type { PassoLinhaDoTempo, TomEvento } from "@/lib/documentosFiscais/calculos";

const COR_PONTO: Record<TomEvento, string> = {
  neutro: "bg-neutral-400",
  brand: "bg-brand-500",
  red: "bg-red-500",
  amber: "bg-amber-500",
  purple: "bg-purple-500",
  sky: "bg-sky-500",
};

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function LinhaDoTempoDocumento({ passos }: { passos: PassoLinhaDoTempo[] }) {
  return (
    <div>
      <p className="mb-4 text-xs text-neutral-400">
        Linha do tempo reconstruída a partir dos dados do documento para fins de demonstração — exceto os passos marcados
        como &quot;evento registrado&quot;, nenhum destes passos corresponde a uma linha gravada em uma tabela de eventos.
      </p>
      <ol className="space-y-5">
        {passos.map((passo, indice) => (
          <li key={passo.id} className="relative flex gap-3 pl-1">
            <div className="flex flex-col items-center">
              <span className={`mt-1 size-2.5 shrink-0 rounded-full ${COR_PONTO[passo.tom]}`} />
              {indice < passos.length - 1 && <span className="mt-1 w-px flex-1 bg-neutral-200" />}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                <p className="text-sm font-medium text-neutral-900">{passo.titulo}</p>
                <span className="text-xs text-neutral-400">{formatarDataHora(passo.dataHora)}</span>
              </div>
              <p className="mt-0.5 text-sm text-neutral-600">{passo.descricao}</p>
              {passo.origem === "evento_real" && (
                <span className="mt-1 inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500">
                  Evento registrado (eventos_fiscais)
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
