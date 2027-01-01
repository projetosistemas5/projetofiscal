"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { SistemaComercialForm } from "@/components/sistemasComerciais/SistemaComercialForm";

export default function NovoSistemaComercialPage() {
  const router = useRouter();

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/sistemas-integrados" className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100">
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
        <h1 className="text-lg font-semibold text-neutral-900">Novo sistema comercial</h1>
      </div>
      <SistemaComercialForm
        onSalvo={(sistema) => router.push(`/sistemas-integrados/${sistema.id}`)}
        onCancelar={() => router.push("/sistemas-integrados")}
      />
    </div>
  );
}
