"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EstabelecimentoForm } from "@/components/cadastros/EstabelecimentoForm";

export default function NovoEstabelecimentoPage() {
  const router = useRouter();

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          href="/estabelecimentos"
          className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
        <h1 className="text-lg font-semibold text-neutral-900">Novo estabelecimento</h1>
      </div>
      <EstabelecimentoForm
        onSalvo={(estabelecimento) => router.push(`/estabelecimentos/${estabelecimento.id}`)}
        onCancelar={() => router.push("/estabelecimentos")}
      />
    </div>
  );
}
