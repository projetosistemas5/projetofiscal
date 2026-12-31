import { FileCheck2 } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function EmissoesPage() {
  return (
    <EmptyState
      titulo="Emissões"
      descricao="Acompanhamento detalhado das emissões de NFC-e será implementado em uma etapa futura."
      icon={FileCheck2}
    />
  );
}
