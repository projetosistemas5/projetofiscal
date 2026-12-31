"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, Plus, Power, Store } from "lucide-react";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import { buscarEmpresaPorId, ativarEmpresa, inativarEmpresa } from "@/lib/cadastros/empresasService";
import { listarEstabelecimentosPorEmpresa } from "@/lib/cadastros/estabelecimentosService";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { formatarTelefone, formatarCep } from "@/lib/cadastros/mascaras";
import { nomeDaUf } from "@/lib/cadastros/ufs";
import { Panel } from "@/components/ui/Panel";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EstabelecimentosTable } from "@/components/cadastros/EstabelecimentosTable";
import { useToast } from "@/components/ui/ToastProvider";

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-sm text-neutral-900">{valor || "—"}</p>
    </div>
  );
}

export default function EmpresaDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const { notificarSucesso, notificarErro } = useToast();

  const [empresa, setEmpresa] = useState<Empresa | null | undefined>(undefined);
  const [estabelecimentos, setEstabelecimentos] = useState<Estabelecimento[]>([]);
  const [confirmacaoAberta, setConfirmacaoAberta] = useState(false);

  useEffect(() => {
    setEmpresa(buscarEmpresaPorId(id));
    setEstabelecimentos(listarEstabelecimentosPorEmpresa(id));
  }, [id]);

  const empresaPorId = useMemo(() => {
    return (empresaId: string) => (empresaId === empresa?.id ? empresa : undefined);
  }, [empresa]);

  if (empresa === undefined) {
    return <div className="h-40" />;
  }

  if (empresa === null) {
    return <EmptyState titulo="Empresa não encontrada" descricao="Verifique o link ou volte para a listagem." />;
  }

  function handleAlternarSituacao() {
    if (!empresa) return;
    try {
      const atualizada = empresa.situacao === "ativo" ? inativarEmpresa(empresa.id) : ativarEmpresa(empresa.id);
      setEmpresa(atualizada);
      notificarSucesso(atualizada.situacao === "ativo" ? "Empresa ativada." : "Empresa inativada.");
    } catch (erro) {
      notificarErro(erro instanceof Error ? erro.message : "Não foi possível alterar a situação.");
    } finally {
      setConfirmacaoAberta(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/empresas" className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100">
            <ArrowLeft className="size-4" strokeWidth={1.75} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-neutral-900">{empresa.razaoSocial}</h1>
              <BadgeSituacao situacao={empresa.situacao} />
            </div>
            <p className="text-sm text-neutral-500">{empresa.nomeFantasia}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmacaoAberta(true)}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50"
          >
            <Power className="size-4" strokeWidth={1.75} />
            {empresa.situacao === "ativo" ? "Inativar" : "Ativar"}
          </button>
          <Link
            href={`/empresas/${empresa.id}/editar`}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Pencil className="size-4" strokeWidth={1.75} />
            Editar
          </Link>
        </div>
      </div>

      <Panel titulo="Dados principais">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Campo label="CNPJ" valor={formatarCnpj(empresa.cnpj)} />
          <Campo label="Razão social" valor={empresa.razaoSocial} />
          <Campo label="Nome fantasia" valor={empresa.nomeFantasia} />
          <Campo label="Inscrição municipal" valor={empresa.inscricaoMunicipal ?? ""} />
          <Campo label="E-mail" valor={empresa.email} />
          <Campo label="Telefone" valor={formatarTelefone(empresa.telefone)} />
        </div>
      </Panel>

      <Panel titulo="Endereço">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Campo label="CEP" valor={formatarCep(empresa.endereco.cep)} />
          <Campo label="Logradouro" valor={empresa.endereco.logradouro} />
          <Campo label="Número" valor={empresa.endereco.numero} />
          <Campo label="Complemento" valor={empresa.endereco.complemento ?? ""} />
          <Campo label="Bairro" valor={empresa.endereco.bairro} />
          <Campo label="Município" valor={empresa.endereco.municipio} />
          <Campo label="UF" valor={`${empresa.endereco.uf} — ${nomeDaUf(empresa.endereco.uf)}`} />
        </div>
      </Panel>

      <Panel
        titulo={`Estabelecimentos vinculados (${estabelecimentos.length})`}
        acao={
          <Link
            href={`/estabelecimentos/novo?empresaId=${empresa.id}`}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
          >
            <Plus className="size-3.5" strokeWidth={1.75} />
            Novo estabelecimento
          </Link>
        }
      >
        {estabelecimentos.length === 0 ? (
          <EmptyState
            titulo="Nenhum estabelecimento vinculado"
            descricao="Cadastre o primeiro estabelecimento desta empresa."
            icon={Store}
          />
        ) : (
          <EstabelecimentosTable
            estabelecimentos={estabelecimentos}
            empresaPorId={empresaPorId}
            ordenacao={{ campo: "nomeFantasia", direcao: "asc" }}
            onOrdenar={() => {}}
          />
        )}
      </Panel>

      <ConfirmDialog
        aberto={confirmacaoAberta}
        titulo={empresa.situacao === "ativo" ? "Inativar empresa" : "Ativar empresa"}
        descricao={
          empresa.situacao === "ativo"
            ? "A empresa deixará de aparecer como ativa, mas seu histórico e seus estabelecimentos permanecem disponíveis para consulta."
            : "A empresa voltará a ficar disponível como ativa."
        }
        rotuloConfirmar={empresa.situacao === "ativo" ? "Inativar" : "Ativar"}
        tom={empresa.situacao === "ativo" ? "perigo" : "padrao"}
        onConfirmar={handleAlternarSituacao}
        onCancelar={() => setConfirmacaoAberta(false)}
      />
    </div>
  );
}
