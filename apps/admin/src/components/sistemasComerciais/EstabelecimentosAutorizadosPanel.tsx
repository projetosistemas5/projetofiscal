"use client";

import { Building2, Check, X } from "lucide-react";
import type { Estabelecimento } from "@/lib/cadastros/types";
import type { AutorizacaoEstabelecimento } from "@/lib/sistemasComerciais/types";
import { autorizarEstabelecimento, revogarAutorizacao } from "@/lib/sistemasComerciais/autorizacoesService";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { Panel } from "@/components/ui/Panel";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/ToastProvider";
import { apresentarSituacaoAutorizacao } from "./apresentacao";

interface EstabelecimentosAutorizadosPanelProps {
  sistemaComercialId: string;
  estabelecimentos: Estabelecimento[];
  autorizacoes: AutorizacaoEstabelecimento[];
  onAtualizado: (autorizacao: AutorizacaoEstabelecimento) => void;
}

/**
 * A autorizacao de acesso e um conceito do PAINEL (quem este sistema pode
 * atender), independente da situacao cadastral do estabelecimento e de
 * qualquer autorizacao real da SEFAZ. Por isso cada linha mostra as duas
 * situacoes lado a lado, nunca uma so.
 *
 * REESTRUTURACAO ARQUITETURAL: nao ha mais "empresa responsavel" - qualquer
 * estabelecimento cadastrado pode ser autorizado individualmente, inclusive
 * em grupos diferentes do sistema comercial (a autorizacao e sempre por
 * estabelecimento, nunca herdada de grupo ou empresa).
 */
export function EstabelecimentosAutorizadosPanel({
  sistemaComercialId,
  estabelecimentos,
  autorizacoes,
  onAtualizado,
}: EstabelecimentosAutorizadosPanelProps) {
  const { notificarSucesso } = useToast();

  function porEstabelecimento(estabelecimentoId: string): AutorizacaoEstabelecimento | undefined {
    return autorizacoes.find((a) => a.estabelecimentoId === estabelecimentoId);
  }

  function handleAutorizar(estabelecimentoId: string) {
    const atualizado = autorizarEstabelecimento(sistemaComercialId, estabelecimentoId);
    onAtualizado(atualizado);
    notificarSucesso("Estabelecimento autorizado.");
  }

  function handleRevogar(estabelecimentoId: string) {
    const atualizado = revogarAutorizacao(sistemaComercialId, estabelecimentoId);
    if (atualizado) {
      onAtualizado(atualizado);
      notificarSucesso("Autorização revogada.");
    }
  }

  return (
    <Panel titulo="Estabelecimentos autorizados">
      {estabelecimentos.length === 0 ? (
        <EmptyState
          titulo="Nenhum estabelecimento cadastrado"
          descricao="Cadastre um estabelecimento antes de autorizar o acesso do sistema comercial."
          icon={Building2}
        />
      ) : (
        <div className="space-y-2.5">
          {estabelecimentos.map((estabelecimento) => {
            const autorizacao = porEstabelecimento(estabelecimento.id);
            const estaAutorizado = autorizacao?.situacao === "autorizado";
            const apresentacaoAutorizacao = apresentarSituacaoAutorizacao(autorizacao?.situacao ?? null);
            return (
              <div key={estabelecimento.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-neutral-900">{estabelecimento.nomeFantasia}</p>
                  <p className="font-mono text-xs text-neutral-500">{formatarCnpj(estabelecimento.cnpj)}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-xs text-neutral-400">Estabelecimento:</span>
                    <BadgeSituacao situacao={estabelecimento.situacao} />
                    <span className="text-xs text-neutral-400">· Autorização:</span>
                    <StatusPill label={apresentacaoAutorizacao.label} tom={apresentacaoAutorizacao.tom} />
                  </div>
                  {estabelecimento.situacao === "inativo" && estaAutorizado ? (
                    <p className="mt-1 text-xs text-amber-600">
                      Este estabelecimento está inativo, mas a autorização continua ativa — inative o estabelecimento ou revogue a
                      autorização separadamente, se for o caso.
                    </p>
                  ) : null}
                </div>
                {estaAutorizado ? (
                  <button
                    type="button"
                    onClick={() => handleRevogar(estabelecimento.id)}
                    className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                  >
                    <X className="size-3.5" strokeWidth={1.75} />
                    Revogar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAutorizar(estabelecimento.id)}
                    className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
                  >
                    <Check className="size-3.5" strokeWidth={1.75} />
                    Autorizar
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
