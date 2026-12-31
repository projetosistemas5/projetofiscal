import { Store } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function EstabelecimentosPage() {
  return (
    <EmptyState
      titulo="Estabelecimentos"
      descricao="Cadastro de estabelecimentos por empresa, cada um com sua própria UF, inscrição estadual e configurações fiscais, será implementado em uma etapa futura."
      icon={Store}
    />
  );
}
