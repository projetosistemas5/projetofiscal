import { FileX2 } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function CancelamentosPage() {
  return (
    <EmptyState
      titulo="Cancelamentos"
      descricao="Histórico e solicitação de cancelamento de documentos fiscais será implementado em uma etapa futura."
      icon={FileX2}
    />
  );
}
