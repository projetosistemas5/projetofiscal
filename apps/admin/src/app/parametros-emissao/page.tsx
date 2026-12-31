import { SlidersHorizontal } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function ParametrosEmissaoPage() {
  return (
    <EmptyState
      titulo="Parâmetros de emissão"
      descricao="Configuração de séries, numeração e demais parâmetros de emissão será implementada em uma etapa futura."
      icon={SlidersHorizontal}
    />
  );
}
