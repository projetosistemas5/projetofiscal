import { Cog } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function ConfiguracoesGeraisPage() {
  return (
    <EmptyState
      titulo="Configurações gerais"
      descricao="Preferências gerais do painel administrativo serão implementadas em uma etapa futura."
      icon={Cog}
    />
  );
}
