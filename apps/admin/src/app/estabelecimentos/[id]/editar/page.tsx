"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import { buscarEstabelecimentoPorId } from "@/lib/cadastros/estabelecimentosService";
import { listarEmpresas } from "@/lib/cadastros/empresasService";
import { EstabelecimentoForm } from "@/components/cadastros/EstabelecimentoForm";
import { EmptyState } from "@/components/ui/EmptyState";

export default function EditarEstabelecimentoPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [estabelecimento, setEstabelecimento] = useState<Estabelecimento | null | undefined>(undefined);
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);

  useEffect(() => {
    setEstabelecimento(buscarEstabelecimentoPorId(id));
    setEmpresas(listarEmpresas());
  }, [id]);

  if (estabelecimento === undefined || empresas === null) {
    return <div className="h-40" />;
  }

  if (estabelecimento === null) {
    return <EmptyState titulo="Estabelecimento não encontrado" descricao="Verifique o link ou volte para a listagem." />;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          href={`/estabelecimentos/${id}`}
          className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
        <h1 className="text-lg font-semibold text-neutral-900">Editar estabelecimento</h1>
      </div>
      <EstabelecimentoForm
        empresas={empresas}
        estabelecimentoInicial={estabelecimento}
        onSalvo={(estabelecimentoSalvo) => router.push(`/estabelecimentos/${estabelecimentoSalvo.id}`)}
        onCancelar={() => router.push(`/estabelecimentos/${id}`)}
      />
    </div>
  );
}
