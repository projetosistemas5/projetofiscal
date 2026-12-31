import { Building2 } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function EmpresasPage() {
  return (
    <EmptyState
      titulo="Empresas"
      descricao="Cadastro de empresas emissoras (razão social, CNPJ raiz, regime tributário) será implementado em uma etapa futura."
      icon={Building2}
    />
  );
}
