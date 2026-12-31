import { CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import type { SituacaoConfiguracaoFiscal } from "@/lib/configuracaoFiscal/types";
import { StatusPill } from "@/components/ui/StatusPill";
import { apresentarSituacaoConfiguracaoFiscal } from "./apresentacao";

export interface ItemResumoFiscal {
  label: string;
  ok: boolean;
  detalhe: string;
}

interface ResumoSituacaoFiscalProps {
  situacao: SituacaoConfiguracaoFiscal;
  itens: ItemResumoFiscal[];
}

/** Card de resumo visual da situacao fiscal do estabelecimento (Etapa 3, pedido explicito da secao "Experiencia de utilizacao"). */
export function ResumoSituacaoFiscal({ situacao, itens }: ResumoSituacaoFiscalProps) {
  const apresentacao = apresentarSituacaoConfiguracaoFiscal(situacao);

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-900">Situação da configuração fiscal</h2>
        <StatusPill label={apresentacao.label} tom={apresentacao.tom} />
      </div>
      <ul className="mt-4 space-y-2.5">
        {itens.map((item) => (
          <li key={item.label} className="flex items-start gap-2.5 text-sm">
            {item.ok ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-600" strokeWidth={1.75} />
            ) : situacao === "inativa" ? (
              <XCircle className="mt-0.5 size-4 shrink-0 text-neutral-400" strokeWidth={1.75} />
            ) : (
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" strokeWidth={1.75} />
            )}
            <div>
              <p className="text-neutral-800">{item.label}</p>
              <p className="text-xs text-neutral-500">{item.detalhe}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
