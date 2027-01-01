"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { Estabelecimento } from "@/lib/cadastros/types";
import { buscarEstabelecimentoPorId } from "@/lib/cadastros/estabelecimentosService";
import { EstabelecimentoForm } from "@/components/cadastros/EstabelecimentoForm";
import { EmptyState } from "@/components/ui/EmptyState";

export default function EditarEstabelecimentoPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [estabelecimento, setEstabelecimento] = useState<Estabelecimento | null | undefined>(undefined);

  useEffect(() => {
    setEstabelecimento(buscarEstabelecimentoPorId(id));
  }, [id]);

  if (estabelecimento === undefined) {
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
        estabelecimentoInicial={estabelecimento}
        onSalvo={(estabelecimentoSalvo) => router.push(`/estabelecimentos/${estabelecimentoSalvo.id}`)}
        onCancelar={() => router.push(`/estabelecimentos/${id}`)}
      />
    </div>
  );
}
