"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EmpresaForm } from "@/components/cadastros/EmpresaForm";

export default function NovaEmpresaPage() {
  const router = useRouter();

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/empresas" className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100">
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
        <h1 className="text-lg font-semibold text-neutral-900">Nova empresa</h1>
      </div>
      <EmpresaForm
        onSalvo={(empresa) => router.push(`/empresas/${empresa.id}`)}
        onCancelar={() => router.push("/empresas")}
      />
    </div>
  );
}
