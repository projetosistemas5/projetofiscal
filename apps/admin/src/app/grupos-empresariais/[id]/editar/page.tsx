"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { GrupoEmpresarial } from "@/lib/gruposEmpresariais/types";
import { buscarGrupoPorId } from "@/lib/gruposEmpresariais/gruposEmpresariaisService";
import { EmptyState } from "@/components/ui/EmptyState";
import { GrupoEmpresarialForm } from "@/components/gruposEmpresariais/GrupoEmpresarialForm";

export default function EditarGrupoEmpresarialPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [grupo, setGrupo] = useState<GrupoEmpresarial | null | undefined>(undefined);

  useEffect(() => {
    setGrupo(buscarGrupoPorId(id));
  }, [id]);

  if (grupo === undefined) {
    return <div className="h-40" />;
  }

  if (grupo === null) {
    return <EmptyState titulo="Grupo empresarial não encontrado" descricao="Verifique o link ou volte para a listagem." />;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          href={`/grupos-empresariais/${id}`}
          className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
        <h1 className="text-lg font-semibold text-neutral-900">Editar grupo empresarial</h1>
      </div>
      <GrupoEmpresarialForm
        grupo={grupo}
        onSalvo={() => router.push(`/grupos-empresariais/${id}`)}
        onCancelar={() => router.push(`/grupos-empresariais/${id}`)}
      />
    </div>
  );
}
