"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { Empresa } from "@/lib/cadastros/types";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import { EstabelecimentoForm } from "@/components/cadastros/EstabelecimentoForm";

function NovoEstabelecimentoConteudo() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const empresaIdPadrao = searchParams.get("empresaId") ?? undefined;
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);

  useEffect(() => {
    setEmpresas(listarEmpresas());
  }, []);

  if (empresas === null) {
    return <div className="h-40" />;
  }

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
        empresas={empresas}
        empresaIdPadrao={empresaIdPadrao}
        onSalvo={(estabelecimento) => router.push(`/estabelecimentos/${estabelecimento.id}`)}
        onCancelar={() => router.push("/estabelecimentos")}
      />
    </div>
  );
}

export default function NovoEstabelecimentoPage() {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <NovoEstabelecimentoConteudo />
    </Suspense>
  );
}
