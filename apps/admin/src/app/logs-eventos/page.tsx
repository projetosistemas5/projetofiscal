import { ScrollText } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function LogsEventosPage() {
  return (
    <EmptyState
      titulo="Logs e eventos"
      descricao="Monitoramento de logs e eventos do motor fiscal será implementado em uma etapa futura."
      icon={ScrollText}
    />
  );
}
