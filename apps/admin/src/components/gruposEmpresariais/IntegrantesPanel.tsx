"use client";

import { Crown, Store } from "lucide-react";
import type { Estabelecimento } from "@/lib/cadastros/types";
import type { GrupoEmpresarial } from "@/lib/gruposEmpresariais/types";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { Panel } from "@/components/ui/Panel";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusPill } from "@/components/ui/StatusPill";

interface IntegrantesPanelProps {
  grupo: GrupoEmpresarial;
  integrantes: Estabelecimento[];
  onDefinirControladora: (estabelecimentoId: string) => void;
}

/**
 * Lista os estabelecimentos vinculados ao grupo (secao 4 do pedido:
 * "consultar os estabelecimentos integrantes"). A remocao do vinculo
 * acontece sempre pelo proprio formulario do estabelecimento (secao 2) - este
 * painel so permite trocar a controladora entre quem ja e integrante.
 */
export function IntegrantesPanel({ grupo, integrantes, onDefinirControladora }: IntegrantesPanelProps) {
  if (integrantes.length === 0) {
    return (
      <Panel titulo="Estabelecimentos integrantes (0)">
        <EmptyState
          titulo="Nenhum estabelecimento vinculado"
          descricao='Vincule pelo formulário do estabelecimento, no campo "Grupo empresarial".'
          icon={Store}
        />
      </Panel>
    );
  }

  return (
    <Panel titulo={`Estabelecimentos integrantes (${integrantes.length})`}>
      <div className="space-y-2.5">
        {integrantes.map((estabelecimento) => {
          const ehControladora = grupo.estabelecimentoControladorId === estabelecimento.id;
          return (
            <div
              key={estabelecimento.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 px-4 py-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-neutral-900">{estabelecimento.nomeFantasia}</p>
                  {ehControladora ? (
                    <StatusPill label="Controladora" tom="sucesso" />
                  ) : null}
                </div>
                <p className="font-mono text-xs text-neutral-500">{formatarCnpj(estabelecimento.cnpj)}</p>
                <div className="mt-1.5">
                  <BadgeSituacao situacao={estabelecimento.situacao} />
                </div>
              </div>
              {!ehControladora && grupo.situacao === "ativo" ? (
                <button
                  type="button"
                  onClick={() => onDefinirControladora(estabelecimento.id)}
                  className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                >
                  <Crown className="size-3.5" strokeWidth={1.75} />
                  Definir como controladora
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
