"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Archive, ArchiveRestore, Pencil } from "lucide-react";
import type { Estabelecimento } from "@/lib/cadastros/types";
import type { GrupoEmpresarial, HistoricoControladoraGrupo } from "@/lib/gruposEmpresariais/types";
import {
  buscarGrupoPorId,
  listarIntegrantes,
  listarHistoricoControladora,
  definirControladora,
  arquivarGrupo,
  reativarGrupo,
  EstabelecimentoNaoPertenceAoGrupoError,
} from "@/lib/gruposEmpresariais/gruposEmpresariaisService";
import { buscarEstabelecimentoPorId } from "@/lib/cadastros/estabelecimentosService";
import type { ExcecaoPermissaoEstabelecimento, PermissaoPadraoGrupo } from "@/lib/gruposEmpresariais/permissoesGrupo";
import {
  listarPermissoesPadraoDoGrupo,
  definirPermissaoPadraoDoGrupo,
  listarExcecoesDoEstabelecimento,
  definirExcecaoDoEstabelecimento,
  removerExcecaoDoEstabelecimento,
} from "@/lib/gruposEmpresariais/permissoesGrupo";
import type { OperacaoProtegida } from "@/lib/permissoes/operacoes";
import { StatusPill } from "@/components/ui/StatusPill";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IntegrantesPanel } from "@/components/gruposEmpresariais/IntegrantesPanel";
import { HistoricoControladoraPanel } from "@/components/gruposEmpresariais/HistoricoControladoraPanel";
import { EventosAdministrativosPanel } from "@/components/gruposEmpresariais/EventosAdministrativosPanel";
import type { EventoAdministrativoGrupo } from "@/lib/gruposEmpresariais/historicoAdministrativoGrupo";
import { listarEventosAdministrativosDoGrupo } from "@/lib/gruposEmpresariais/historicoAdministrativoGrupo";
import { PermissoesPadraoGrupoPanel } from "@/components/gruposEmpresariais/PermissoesPadraoGrupoPanel";
import { ExcecoesPermissaoPanel } from "@/components/gruposEmpresariais/ExcecoesPermissaoPanel";
import { useToast } from "@/components/ui/ToastProvider";

type Aba = "integrantes" | "permissoes" | "historico";

const ABAS: { chave: Aba; label: string }[] = [
  { chave: "integrantes", label: "Integrantes" },
  { chave: "permissoes", label: "Permissões" },
  { chave: "historico", label: "Histórico" },
];

function GrupoEmpresarialDetalheConteudo() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const abaNaUrl = searchParams.get("aba");
  const aba: Aba = (ABAS.find((a) => a.chave === abaNaUrl)?.chave as Aba | undefined) ?? "integrantes";
  const { notificarSucesso, notificarErro } = useToast();

  const [grupo, setGrupo] = useState<GrupoEmpresarial | null | undefined>(undefined);
  const [integrantes, setIntegrantes] = useState<Estabelecimento[]>([]);
  const [historico, setHistorico] = useState<HistoricoControladoraGrupo[]>([]);
  const [padroes, setPadroes] = useState<PermissaoPadraoGrupo[]>([]);
  const [excecoes, setExcecoes] = useState<ExcecaoPermissaoEstabelecimento[]>([]);
  const [eventos, setEventos] = useState<EventoAdministrativoGrupo[]>([]);
  const [confirmacaoAberta, setConfirmacaoAberta] = useState(false);

  function recarregar() {
    const encontrado = buscarGrupoPorId(id);
    setGrupo(encontrado);
    const listaIntegrantes = listarIntegrantes(id);
    setIntegrantes(listaIntegrantes);
    setHistorico(listarHistoricoControladora(id));
    setPadroes(listarPermissoesPadraoDoGrupo(id));
    setExcecoes(listaIntegrantes.flatMap((e) => listarExcecoesDoEstabelecimento(e.id)));
    setEventos(listarEventosAdministrativosDoGrupo(id));
  }

  useEffect(() => {
    recarregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const excecoesPorEstabelecimento = useCallback(
    (estabelecimentoId: string) => excecoes.filter((e) => e.estabelecimentoId === estabelecimentoId),
    [excecoes],
  );

  function irParaAba(novaAba: Aba) {
    router.push(novaAba === "integrantes" ? `/grupos-empresariais/${id}` : `/grupos-empresariais/${id}?aba=${novaAba}`);
  }

  function handleDefinirPermissaoPadrao(operacao: OperacaoProtegida, permitido: boolean) {
    definirPermissaoPadraoDoGrupo(id, operacao, permitido);
    recarregar();
    notificarSucesso("Permissão padrão do grupo atualizada.");
  }

  function handleDefinirExcecao(estabelecimentoId: string, operacao: OperacaoProtegida, permitido: boolean) {
    definirExcecaoDoEstabelecimento(estabelecimentoId, operacao, permitido);
    recarregar();
    notificarSucesso("Exceção individual atualizada.");
  }

  function handleRemoverExcecao(estabelecimentoId: string, operacao: OperacaoProtegida) {
    removerExcecaoDoEstabelecimento(estabelecimentoId, operacao);
    recarregar();
    notificarSucesso("Exceção removida - o estabelecimento volta a herdar o padrão do grupo.");
  }

  function nomePorEstabelecimentoId(estabelecimentoId: string): string {
    return buscarEstabelecimentoPorId(estabelecimentoId)?.nomeFantasia ?? "Estabelecimento removido";
  }

  function handleDefinirControladora(estabelecimentoId: string) {
    try {
      definirControladora(id, estabelecimentoId);
      recarregar();
      notificarSucesso("Controladora atualizada.");
    } catch (erro) {
      if (erro instanceof EstabelecimentoNaoPertenceAoGrupoError) {
        notificarErro(erro.message);
      } else {
        notificarErro(erro instanceof Error ? erro.message : "Não foi possível definir a controladora.");
      }
    }
  }

  function handleAlternarArquivamento() {
    if (!grupo) return;
    try {
      const atualizado = grupo.situacao === "ativo" ? arquivarGrupo(grupo.id) : reativarGrupo(grupo.id);
      recarregar();
      notificarSucesso(atualizado.situacao === "ativo" ? "Grupo reativado." : "Grupo arquivado.");
    } catch (erro) {
      notificarErro(erro instanceof Error ? erro.message : "Não foi possível alterar a situação do grupo.");
    } finally {
      setConfirmacaoAberta(false);
    }
  }

  if (grupo === undefined) {
    return <div className="h-40" />;
  }

  if (grupo === null) {
    return <EmptyState titulo="Grupo empresarial não encontrado" descricao="Verifique o link ou volte para a listagem." />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/grupos-empresariais"
            className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
          >
            <ArrowLeft className="size-4" strokeWidth={1.75} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-neutral-900">{grupo.nome}</h1>
              <StatusPill label={grupo.situacao === "ativo" ? "Ativo" : "Arquivado"} tom={grupo.situacao === "ativo" ? "sucesso" : "neutro"} />
            </div>
            {grupo.descricao ? <p className="text-sm text-neutral-500">{grupo.descricao}</p> : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmacaoAberta(true)}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50"
          >
            {grupo.situacao === "ativo" ? (
              <Archive className="size-4" strokeWidth={1.75} />
            ) : (
              <ArchiveRestore className="size-4" strokeWidth={1.75} />
            )}
            {grupo.situacao === "ativo" ? "Arquivar" : "Reativar"}
          </button>
          <Link
            href={`/grupos-empresariais/${grupo.id}/editar`}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Pencil className="size-4" strokeWidth={1.75} />
            Editar
          </Link>
        </div>
      </div>

      <div className="flex gap-1 border-b border-neutral-200">
        {ABAS.map((item) => (
          <button
            key={item.chave}
            type="button"
            onClick={() => irParaAba(item.chave)}
            className={`border-b-2 px-3 py-2 text-sm font-medium ${
              aba === item.chave ? "border-brand-600 text-brand-700" : "border-transparent text-neutral-500 hover:text-neutral-700"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {aba === "integrantes" ? (
        <IntegrantesPanel grupo={grupo} integrantes={integrantes} onDefinirControladora={handleDefinirControladora} />
      ) : null}

      {aba === "permissoes" ? (
        <div className="space-y-5">
          <PermissoesPadraoGrupoPanel
            somenteLeitura={grupo.situacao === "arquivado"}
            padroes={padroes}
            onDefinir={handleDefinirPermissaoPadrao}
          />
          <ExcecoesPermissaoPanel
            somenteLeitura={grupo.situacao === "arquivado"}
            integrantes={integrantes}
            padroes={padroes}
            excecoesPorEstabelecimento={excecoesPorEstabelecimento}
            onDefinirExcecao={handleDefinirExcecao}
            onRemoverExcecao={handleRemoverExcecao}
          />
        </div>
      ) : null}

      {aba === "historico" ? (
        <div className="space-y-5">
          <HistoricoControladoraPanel historico={historico} nomePorEstabelecimentoId={nomePorEstabelecimentoId} />
          <EventosAdministrativosPanel eventos={eventos} />
        </div>
      ) : null}

      <ConfirmDialog
        aberto={confirmacaoAberta}
        titulo={grupo.situacao === "ativo" ? "Arquivar grupo" : "Reativar grupo"}
        descricao={
          grupo.situacao === "ativo"
            ? "O grupo deixa de aparecer como ativo e não poderá receber novos vínculos. Os estabelecimentos já vinculados e o histórico de controladora permanecem preservados."
            : "O grupo volta a ficar ativo e poderá receber novos vínculos."
        }
        rotuloConfirmar={grupo.situacao === "ativo" ? "Arquivar" : "Reativar"}
        tom={grupo.situacao === "ativo" ? "perigo" : "padrao"}
        onConfirmar={handleAlternarArquivamento}
        onCancelar={() => setConfirmacaoAberta(false)}
      />
    </div>
  );
}

export default function GrupoEmpresarialDetalhePage() {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <GrupoEmpresarialDetalheConteudo />
    </Suspense>
  );
}
