import { AlertTriangle } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function RejeicoesPage() {
  return (
    <EmptyState
      titulo="Rejeições e erros"
      descricao="Detalhamento de rejeições fiscais e erros de comunicação será implementado em uma etapa futura."
      icon={AlertTriangle}
    />
  );
}
