import { Users } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function UsuariosPage() {
  return (
    <EmptyState
      titulo="Usuários"
      descricao="Controle de usuários e permissões por empresa (autenticação via Supabase Auth) será implementado em uma etapa futura."
      icon={Users}
    />
  );
}
