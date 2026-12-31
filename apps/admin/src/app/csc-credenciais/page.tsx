import { KeyRound } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function CscCredenciaisPage() {
  return (
    <EmptyState
      titulo="CSC e credenciais"
      descricao="Gestão do Código de Segurança do Contribuinte e credenciais estaduais por estabelecimento será implementada em uma etapa futura."
      icon={KeyRound}
    />
  );
}
