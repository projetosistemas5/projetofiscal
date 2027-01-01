"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, Power } from "lucide-react";
import type { Estabelecimento } from "@/lib/cadastros/types";
import { buscarEstabelecimentoPorId, ativarEstabelecimento, inativarEstabelecimento } from "@/lib/cadastros/estabelecimentosService";
import type { GrupoEmpresarial } from "@/lib/gruposEmpresariais/types";
import { buscarGrupoPorId } from "@/lib/gruposEmpresariais/gruposEmpresariaisService";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { formatarCep } from "@/lib/cadastros/mascaras";
import { nomeDaUf } from "@/lib/cadastros/ufs";
import { Panel } from "@/components/ui/Panel";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfiguracaoFiscalTab } from "@/components/configuracaoFiscal/ConfiguracaoFiscalTab";

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-sm text-neutral-900">{valor || "—"}</p>
    </div>
  );
}

type Aba = "geral" | "fiscal";

function EstabelecimentoDetalheConteudo() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const aba: Aba = searchParams.get("aba") === "fiscal" ? "fiscal" : "geral";
  const { notificarSucesso, notificarErro } = useToast();

  const [estabelecimento, setEstabelecimento] = useState<Estabelecimento | null | undefined>(undefined);
  const [grupo, setGrupo] = useState<GrupoEmpresarial | null>(null);
  const [confirmacaoAberta, setConfirmacaoAberta] = useState(false);

  useEffect(() => {
    const encontrado = buscarEstabelecimentoPorId(id);
    setEstabelecimento(encontrado);
    if (encontrado) {
      setGrupo(encontrado.grupoEmpresarialId ? buscarGrupoPorId(encontrado.grupoEmpresarialId) : null);
    }
  }, [id]);

  if (estabelecimento === undefined) {
    return <div className="h-40" />;
  }

  if (estabelecimento === null) {
    return <EmptyState titulo="Estabelecimento não encontrado" descricao="Verifique o link ou volte para a listagem." />;
  }

  function handleAlternarSituacao() {
    if (!estabelecimento) return;
    try {
      const atualizado =
        estabelecimento.situacao === "ativo"
          ? inativarEstabelecimento(estabelecimento.id)
          : ativarEstabelecimento(estabelecimento.id);
      setEstabelecimento(atualizado);
      notificarSucesso(atualizado.situacao === "ativo" ? "Estabelecimento ativado." : "Estabelecimento inativado.");
    } catch (erro) {
      notificarErro(erro instanceof Error ? erro.message : "Não foi possível alterar a situação.");
    } finally {
      setConfirmacaoAberta(false);
    }
  }

  function irParaAba(novaAba: Aba) {
    const url = novaAba === "fiscal" ? `/estabelecimentos/${id}?aba=fiscal` : `/estabelecimentos/${id}`;
    router.push(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/estabelecimentos"
            className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
          >
            <ArrowLeft className="size-4" strokeWidth={1.75} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-neutral-900">{estabelecimento.nomeFantasia}</h1>
              <BadgeSituacao situacao={estabelecimento.situacao} />
            </div>
            <p className="text-sm text-neutral-500">
              {estabelecimento.razaoSocial}
              {grupo ? (
                <>
                  {" "}
                  · Grupo:{" "}
                  <Link href={`/grupos-empresariais/${grupo.id}`} className="text-brand-700 hover:underline">
                    {grupo.nome}
                  </Link>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmacaoAberta(true)}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50"
          >
            <Power className="size-4" strokeWidth={1.75} />
            {estabelecimento.situacao === "ativo" ? "Inativar" : "Ativar"}
          </button>
          <Link
            href={`/estabelecimentos/${estabelecimento.id}/editar`}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Pencil className="size-4" strokeWidth={1.75} />
            Editar
          </Link>
        </div>
      </div>

      <div className="flex gap-1 border-b border-neutral-200">
        <button
          type="button"
          onClick={() => irParaAba("geral")}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${
            aba === "geral" ? "border-brand-600 text-brand-700" : "border-transparent text-neutral-500 hover:text-neutral-700"
          }`}
        >
          Visão geral
        </button>
        <button
          type="button"
          onClick={() => irParaAba("fiscal")}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${
            aba === "fiscal" ? "border-brand-600 text-brand-700" : "border-transparent text-neutral-500 hover:text-neutral-700"
          }`}
        >
          Configurações fiscais
        </button>
      </div>

      {aba === "geral" ? (
        <div className="space-y-5">
          <Panel titulo="Identificação">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Campo label="CNPJ" valor={formatarCnpj(estabelecimento.cnpj)} />
              <Campo label="Razão social" valor={estabelecimento.razaoSocial} />
              <Campo label="Nome fantasia" valor={estabelecimento.nomeFantasia} />
              <Campo label="Inscrição estadual" valor={estabelecimento.inscricaoEstadual} />
              <Campo label="Inscrição municipal" valor={estabelecimento.inscricaoMunicipal ?? ""} />
            </div>
          </Panel>

          <Panel titulo="Localização">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Campo label="CEP" valor={formatarCep(estabelecimento.endereco.cep)} />
              <Campo label="Logradouro" valor={estabelecimento.endereco.logradouro} />
              <Campo label="Número" valor={estabelecimento.endereco.numero} />
              <Campo label="Complemento" valor={estabelecimento.endereco.complemento ?? ""} />
              <Campo label="Bairro" valor={estabelecimento.endereco.bairro} />
              <Campo label="Município" valor={estabelecimento.endereco.municipio} />
              <Campo label="UF" valor={`${estabelecimento.endereco.uf} — ${nomeDaUf(estabelecimento.endereco.uf)}`} />
            </div>
          </Panel>
        </div>
      ) : (
        <ConfiguracaoFiscalTab estabelecimento={estabelecimento} />
      )}

      <ConfirmDialog
        aberto={confirmacaoAberta}
        titulo={estabelecimento.situacao === "ativo" ? "Inativar estabelecimento" : "Ativar estabelecimento"}
        descricao={
          estabelecimento.situacao === "ativo"
            ? "O estabelecimento deixará de aparecer como ativo, mas seu histórico permanece disponível para consulta."
            : "O estabelecimento voltará a ficar disponível como ativo."
        }
        rotuloConfirmar={estabelecimento.situacao === "ativo" ? "Inativar" : "Ativar"}
        tom={estabelecimento.situacao === "ativo" ? "perigo" : "padrao"}
        onConfirmar={handleAlternarSituacao}
        onCancelar={() => setConfirmacaoAberta(false)}
      />
    </div>
  );
}

export default function EstabelecimentoDetalhePage() {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <EstabelecimentoDetalheConteudo />
    </Suspense>
  );
}
