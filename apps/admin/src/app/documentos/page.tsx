import { FileText } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function DocumentosPage() {
  return (
    <EmptyState
      titulo="Documentos fiscais"
      descricao="Listagem e consulta de documentos fiscais (XML, protocolo, status) será implementada em uma etapa futura."
      icon={FileText}
    />
  );
}
