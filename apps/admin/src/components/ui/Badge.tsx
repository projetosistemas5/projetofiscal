import type { StatusDocumentoFiscal } from "@/lib/types";

const ESTILOS_STATUS: Record<StatusDocumentoFiscal, string> = {
  autorizado: "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200",
  rejeitado: "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200",
  cancelado: "bg-neutral-100 text-neutral-600 ring-1 ring-inset ring-neutral-200",
  erro_comunicacao: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  situacao_desconhecida: "bg-purple-50 text-purple-700 ring-1 ring-inset ring-purple-200",
  pendente_retorno: "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200",
};

export const LABEL_STATUS: Record<StatusDocumentoFiscal, string> = {
  autorizado: "Autorizado",
  rejeitado: "Rejeitado",
  cancelado: "Cancelado",
  erro_comunicacao: "Erro de comunicação",
  situacao_desconhecida: "Situação desconhecida",
  pendente_retorno: "Pendente",
};

export function BadgeStatus({ status }: { status: StatusDocumentoFiscal }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${ESTILOS_STATUS[status]}`}
    >
      {LABEL_STATUS[status]}
    </span>
  );
}
