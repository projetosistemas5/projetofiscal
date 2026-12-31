"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { Empresa } from "@/lib/cadastros/types";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import { buscarSistemaComercialPorId } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { SistemaComercialForm } from "@/components/sistemasComerciais/SistemaComercialForm";
import { EmptyState } from "@/components/ui/EmptyState";

export default function EditarSistemaComercialPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [sistema, setSistema] = useState<SistemaComercial | null | undefined>(undefined);
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);

  useEffect(() => {
    setSistema(buscarSistemaComercialPorId(id));
    setEmpresas(listarEmpresas());
  }, [id]);

  if (sistema === undefined || empresas === null) {
    return <div className="h-40" />;
  }

  if (sistema === null) {
    return <EmptyState titulo="Sistema comercial não encontrado" descricao="Verifique o link ou volte para a listagem." />;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          href={`/sistemas-integrados/${id}`}
          className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
        <h1 className="text-lg font-semibold text-neutral-900">Editar sistema comercial</h1>
      </div>
      <SistemaComercialForm
        empresas={empresas}
        sistemaInicial={sistema}
        onSalvo={(sistemaSalvo) => router.push(`/sistemas-integrados/${sistemaSalvo.id}`)}
        onCancelar={() => router.push(`/sistemas-integrados/${id}`)}
      />
    </div>
  );
}
