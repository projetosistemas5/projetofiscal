"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, Power } from "lucide-react";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import { buscarEmpresaPorId } from "@/lib/cadastros/empresasService";
import { listarEstabelecimentosPorEmpresa } from "@/lib/cadastros/estabelecimentosService";
import type { AutorizacaoEstabelecimento, CredencialAcesso, SistemaComercial } from "@/lib/sistemasComerciais/types";
import {
  ativarSistemaComercial,
  buscarSistemaComercialPorId,
  inativarSistemaComercial,
} from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { listarAutorizacoesPorSistema } from "@/lib/sistemasComerciais/autorizacoesService";
import { listarCredenciaisPorSistema } from "@/lib/sistemasComerciais/credenciaisService";
import { Panel } from "@/components/ui/Panel";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { ResumoSistemaComercial } from "@/components/sistemasComerciais/ResumoSistemaComercial";
import { EstabelecimentosAutorizadosPanel } from "@/components/sistemasComerciais/EstabelecimentosAutorizadosPanel";
import { ConfiguracaoApiPanel } from "@/components/sistemasComerciais/ConfiguracaoApiPanel";
import { CredenciaisPanel } from "@/components/sistemasComerciais/CredenciaisPanel";
import { PermissoesPanel } from "@/components/sistemasComerciais/PermissoesPanel";

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-sm text-neutral-900">{valor || "—"}</p>
    </div>
  );
}

type Aba = "geral" | "estabelecimentos" | "api" | "credenciais" | "permissoes";

const ABAS: { chave: Aba; label: string }[] = [
  { chave: "geral", label: "Visão geral" },
  { chave: "estabelecimentos", label: "Estabelecimentos autorizados" },
  { chave: "api", label: "Configuração da API" },
  { chave: "credenciais", label: "Credenciais" },
  { chave: "permissoes", label: "Permissões" },
];

function SistemaComercialDetalheConteudo() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const abaNaUrl = searchParams.get("aba");
  const aba: Aba = (ABAS.find((a) => a.chave === abaNaUrl)?.chave as Aba | undefined) ?? "geral";
  const { notificarSucesso, notificarErro } = useToast();

  const [sistema, setSistema] = useState<SistemaComercial | null | undefined>(undefined);
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [estabelecimentosDaEmpresa, setEstabelecimentosDaEmpresa] = useState<Estabelecimento[]>([]);
  const [autorizacoes, setAutorizacoes] = useState<AutorizacaoEstabelecimento[]>([]);
  const [credenciais, setCredenciais] = useState<CredencialAcesso[]>([]);
  const [confirmacaoAberta, setConfirmacaoAberta] = useState(false);

  useEffect(() => {
    const encontrado = buscarSistemaComercialPorId(id);
    setSistema(encontrado);
    if (encontrado) {
      setEmpresa(buscarEmpresaPorId(encontrado.empresaId));
      setEstabelecimentosDaEmpresa(listarEstabelecimentosPorEmpresa(encontrado.empresaId));
      setAutorizacoes(listarAutorizacoesPorSistema(encontrado.id));
      setCredenciais(listarCredenciaisPorSistema(encontrado.id));
    }
  }, [id]);

  const quantidadeEstabelecimentosAutorizados = useMemo(
    () => autorizacoes.filter((a) => a.situacao === "autorizado").length,
    [autorizacoes],
  );

  if (sistema === undefined) {
    return <div className="h-40" />;
  }

  if (sistema === null) {
    return <EmptyState titulo="Sistema comercial não encontrado" descricao="Verifique o link ou volte para a listagem." />;
  }

  function handleAlternarSituacao() {
    if (!sistema) return;
    try {
      const atualizado = sistema.situacao === "ativo" ? inativarSistemaComercial(sistema.id) : ativarSistemaComercial(sistema.id);
      setSistema(atualizado);
      notificarSucesso(atualizado.situacao === "ativo" ? "Sistema comercial ativado." : "Sistema comercial inativado.");
    } catch (erro) {
      notificarErro(erro instanceof Error ? erro.message : "Não foi possível alterar a situação.");
    } finally {
      setConfirmacaoAberta(false);
    }
  }

  function irParaAba(novaAba: Aba) {
    router.push(novaAba === "geral" ? `/sistemas-integrados/${id}` : `/sistemas-integrados/${id}?aba=${novaAba}`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/sistemas-integrados"
            className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
          >
            <ArrowLeft className="size-4" strokeWidth={1.75} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-neutral-900">{sistema.nome}</h1>
              <BadgeSituacao situacao={sistema.situacao} />
            </div>
            <p className="font-mono text-xs text-neutral-500">{sistema.identificadorInterno}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmacaoAberta(true)}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50"
          >
            <Power className="size-4" strokeWidth={1.75} />
            {sistema.situacao === "ativo" ? "Inativar" : "Ativar"}
          </button>
          <Link
            href={`/sistemas-integrados/${sistema.id}/editar`}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Pencil className="size-4" strokeWidth={1.75} />
            Editar
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-neutral-200">
        {ABAS.map((item) => (
          <button
            key={item.chave}
            type="button"
            onClick={() => irParaAba(item.chave)}
            className={`border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${
              aba === item.chave ? "border-brand-600 text-brand-700" : "border-transparent text-neutral-500 hover:text-neutral-700"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {aba === "geral" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-1">
            <ResumoSistemaComercial
              sistema={sistema}
              empresa={empresa}
              quantidadeEstabelecimentosAutorizados={quantidadeEstabelecimentosAutorizados}
              credenciais={credenciais}
            />
          </div>
          <div className="lg:col-span-2">
            <Panel titulo="Dados do sistema comercial">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Campo label="Nome" valor={sistema.nome} />
                <Campo label="Identificador interno" valor={sistema.identificadorInterno} />
                <Campo label="Descrição" valor={sistema.descricao ?? ""} />
                <Campo label="Observações administrativas" valor={sistema.observacoes ?? ""} />
                <Campo label="Data de cadastro" valor={new Date(sistema.criadoEm).toLocaleDateString("pt-BR")} />
                <Campo label="Última atualização" valor={new Date(sistema.atualizadoEm).toLocaleDateString("pt-BR")} />
              </div>
            </Panel>
          </div>
        </div>
      ) : null}

      {aba === "estabelecimentos" ? (
        <EstabelecimentosAutorizadosPanel
          sistemaComercialId={sistema.id}
          estabelecimentosDaEmpresa={estabelecimentosDaEmpresa}
          autorizacoes={autorizacoes}
          onAtualizado={(autorizacao) =>
            setAutorizacoes((atual) => [...atual.filter((a) => a.estabelecimentoId !== autorizacao.estabelecimentoId), autorizacao])
          }
        />
      ) : null}

      {aba === "api" ? <ConfiguracaoApiPanel sistema={sistema} onAtualizado={setSistema} /> : null}

      {aba === "credenciais" ? (
        <CredenciaisPanel
          sistemaComercialId={sistema.id}
          credenciais={credenciais}
          onAtualizado={(credencial) => setCredenciais((atual) => [...atual.filter((c) => c.id !== credencial.id), credencial])}
        />
      ) : null}

      {aba === "permissoes" ? <PermissoesPanel sistema={sistema} onAtualizado={setSistema} /> : null}

      <ConfirmDialog
        aberto={confirmacaoAberta}
        titulo={sistema.situacao === "ativo" ? "Inativar sistema comercial" : "Ativar sistema comercial"}
        descricao={
          sistema.situacao === "ativo"
            ? "O sistema deixará de aparecer como ativo. As autorizações de estabelecimento e as credenciais não são alteradas automaticamente."
            : "O sistema voltará a ficar disponível como ativo."
        }
        rotuloConfirmar={sistema.situacao === "ativo" ? "Inativar" : "Ativar"}
        tom={sistema.situacao === "ativo" ? "perigo" : "padrao"}
        onConfirmar={handleAlternarSituacao}
        onCancelar={() => setConfirmacaoAberta(false)}
      />
    </div>
  );
}

export default function SistemaComercialDetalhePage() {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <SistemaComercialDetalheConteudo />
    </Suspense>
  );
}
