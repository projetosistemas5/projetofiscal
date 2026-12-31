import type { SituacaoCadastro } from "@/lib/cadastros/types";
import { LABEL_SITUACAO } from "@/lib/cadastros/types";

export function BadgeSituacao({ situacao }: { situacao: SituacaoCadastro }) {
  const ativo = situacao === "ativo";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${
        ativo
          ? "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200"
          : "bg-neutral-100 text-neutral-600 ring-1 ring-inset ring-neutral-200"
      }`}
    >
      <span className={`size-1.5 rounded-full ${ativo ? "bg-brand-500" : "bg-neutral-400"}`} />
      {LABEL_SITUACAO[situacao]}
    </span>
  );
}
