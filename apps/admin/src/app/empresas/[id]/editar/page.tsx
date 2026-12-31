"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { Empresa } from "@/lib/cadastros/types";
import { buscarEmpresaPorId } from "@/lib/cadastros/empresasService";
import { EmpresaForm } from "@/components/cadastros/EmpresaForm";
import { EmptyState } from "@/components/ui/EmptyState";

export default function EditarEmpresaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [empresa, setEmpresa] = useState<Empresa | null | undefined>(undefined);

  useEffect(() => {
    setEmpresa(buscarEmpresaPorId(id));
  }, [id]);

  if (empresa === undefined) {
    return <div className="h-40" />;
  }

  if (empresa === null) {
    return <EmptyState titulo="Empresa não encontrada" descricao="Verifique o link ou volte para a listagem." />;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          href={`/empresas/${id}`}
          className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
        <h1 className="text-lg font-semibold text-neutral-900">Editar empresa</h1>
      </div>
      <EmpresaForm
        empresaInicial={empresa}
        onSalvo={(empresaSalva) => router.push(`/empresas/${empresaSalva.id}`)}
        onCancelar={() => router.push(`/empresas/${id}`)}
      />
    </div>
  );
}
