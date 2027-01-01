"use client";

import { Check, X } from "lucide-react";
import {
  OPERACOES_PROTEGIDAS,
  LABEL_CATEGORIA_OPERACAO,
  DEFINICAO_OPERACOES,
  operacoesPorCategoria,
  type CategoriaOperacao,
} from "@/lib/permissoes/operacoes";
import type { PermissaoPadraoGrupo } from "@/lib/gruposEmpresariais/permissoesGrupo";
import { Panel } from "@/components/ui/Panel";

const CATEGORIAS: CategoriaOperacao[] = ["fiscal", "configuracoes", "administracao"];

interface PermissoesPadraoGrupoPanelProps {
  somenteLeitura: boolean;
  padroes: PermissaoPadraoGrupo[];
  onDefinir: (operacao: (typeof OPERACOES_PROTEGIDAS)[number], permitido: boolean) => void;
}

/**
 * Permissoes PADRAO do grupo (secao 5-6 da reestruturacao) - uma por
 * operacao do catalogo canonico. "Nao configurado" e um terceiro estado
 * visivel (nunca escondido como se fosse "bloqueado" sem explicacao) -
 * ver PERMITIDO_SE_NAO_CONFIGURADO em src/lib/permissoes/avaliacao.ts para a
 * politica real aplicada enquanto isso.
 */
export function PermissoesPadraoGrupoPanel({ somenteLeitura, padroes, onDefinir }: PermissoesPadraoGrupoPanelProps) {
  function valorAtual(operacao: (typeof OPERACOES_PROTEGIDAS)[number]): boolean | null {
    const entrada = padroes.find((p) => p.operacao === operacao);
    return entrada ? entrada.permitido : null;
  }

  return (
    <div className="space-y-5">
      {somenteLeitura ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Grupo arquivado - as permissões continuam visíveis, mas não podem ser alteradas enquanto o grupo não for
          reativado.
        </p>
      ) : null}
      {CATEGORIAS.map((categoria) => (
        <Panel key={categoria} titulo={LABEL_CATEGORIA_OPERACAO[categoria]}>
          <div className="space-y-2">
            {operacoesPorCategoria(categoria).map((operacao) => {
              const atual = valorAtual(operacao);
              return (
                <div
                  key={operacao}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 px-4 py-2.5"
                >
                  <div>
                    <p className="text-sm font-medium text-neutral-900">{DEFINICAO_OPERACOES[operacao].label}</p>
                    <p className="text-xs text-neutral-500">{DEFINICAO_OPERACOES[operacao].descricao}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {atual === null ? (
                      <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-500">
                        Não configurado (bloqueado)
                      </span>
                    ) : null}
                    <button
                      type="button"
                      disabled={somenteLeitura}
                      onClick={() => onDefinir(operacao, true)}
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                        atual === true
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"
                      }`}
                    >
                      <Check className="size-3.5" strokeWidth={1.75} />
                      Permitir
                    </button>
                    <button
                      type="button"
                      disabled={somenteLeitura}
                      onClick={() => onDefinir(operacao, false)}
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                        atual === false
                          ? "border-red-200 bg-red-50 text-red-700"
                          : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"
                      }`}
                    >
                      <X className="size-3.5" strokeWidth={1.75} />
                      Bloquear
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      ))}
    </div>
  );
}
