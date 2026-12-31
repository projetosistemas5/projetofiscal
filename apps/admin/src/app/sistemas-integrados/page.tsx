import { Plug } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function SistemasIntegradosPage() {
  return (
    <EmptyState
      titulo="Sistemas integrados"
      descricao="Gestão dos sistemas comerciais que consomem a API do Motor Fiscal será implementada em uma etapa futura."
      icon={Plug}
    />
  );
}
