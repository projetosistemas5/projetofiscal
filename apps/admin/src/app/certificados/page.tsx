import { ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export default function CertificadosPage() {
  return (
    <EmptyState
      titulo="Certificados digitais"
      descricao="Gestão de certificados A1 por estabelecimento (nunca armazenados em texto puro) será implementada em uma etapa futura."
      icon={ShieldCheck}
    />
  );
}
