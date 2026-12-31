import { Settings2 } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function ConfiguracoesFiscaisPage() {
  return (
    <EmptyState
      titulo="Configurações fiscais"
      descricao="Parâmetros fiscais por estabelecimento (regime tributário, séries, ambiente) serão implementados em uma etapa futura."
      icon={Settings2}
    />
  );
}
