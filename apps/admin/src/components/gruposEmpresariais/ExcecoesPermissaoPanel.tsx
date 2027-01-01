"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { Estabelecimento } from "@/lib/cadastros/types";
import {
  LABEL_CATEGORIA_OPERACAO,
  DEFINICAO_OPERACOES,
  operacoesPorCategoria,
  type CategoriaOperacao,
  type OperacaoProtegida,
} from "@/lib/permissoes/operacoes";
import type { ExcecaoPermissaoEstabelecimento, PermissaoPadraoGrupo } from "@/lib/gruposEmpresariais/permissoesGrupo";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import { EmptyState } from "@/components/ui/EmptyState";

const CATEGORIAS: CategoriaOperacao[] = ["fiscal", "configuracoes", "administracao"];

interface ExcecoesPermissaoPanelProps {
  somenteLeitura: boolean;
  integrantes: Estabelecimento[];
  padroes: PermissaoPadraoGrupo[];
  excecoesPorEstabelecimento: (estabelecimentoId: string) => ExcecaoPermissaoEstabelecimento[];
  onDefinirExcecao: (estabelecimentoId: string, operacao: OperacaoProtegida, permitido: boolean) => void;
  onRemoverExcecao: (estabelecimentoId: string, operacao: OperacaoProtegida) => void;
}

/**
 * Excecoes INDIVIDUAIS por estabelecimento (secao 6) - sempre decididas
 * dentro do contexto de UM integrante por vez, nunca em lote, para deixar
 * claro que cada excecao e de um estabelecimento especifico e nunca e
 * apagada quando o padrao do grupo muda em outro lugar.
 */
export function ExcecoesPermissaoPanel({
  somenteLeitura,
  integrantes,
  padroes,
  excecoesPorEstabelecimento,
  onDefinirExcecao,
  onRemoverExcecao,
}: ExcecoesPermissaoPanelProps) {
  const [estabelecimentoId, setEstabelecimentoId] = useState<string>(integrantes[0]?.id ?? "");

  const excecoes = useMemo(
    () => (estabelecimentoId ? excecoesPorEstabelecimento(estabelecimentoId) : []),
    [estabelecimentoId, excecoesPorEstabelecimento],
  );

  function padraoDoGrupo(operacao: OperacaoProtegida): boolean | null {
    const entrada = padroes.find((p) => p.operacao === operacao);
    return entrada ? entrada.permitido : null;
  }

  if (integrantes.length === 0) {
    return (
      <Panel titulo="Exceções por estabelecimento">
        <EmptyState
          titulo="Nenhum estabelecimento integrante"
          descricao="Vincule estabelecimentos ao grupo para configurar exceções individuais."
        />
      </Panel>
    );
  }

  return (
    <Panel titulo="Exceções por estabelecimento">
      <div className="mb-4 max-w-sm">
        <Select value={estabelecimentoId} onChange={(e) => setEstabelecimentoId(e.target.value)}>
          {integrantes.map((estabelecimento) => (
            <option key={estabelecimento.id} value={estabelecimento.id}>
              {estabelecimento.nomeFantasia}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-5">
        {CATEGORIAS.map((categoria) => (
          <div key={categoria}>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-neutral-500 uppercase">
              {LABEL_CATEGORIA_OPERACAO[categoria]}
            </h3>
            <div className="space-y-2">
              {operacoesPorCategoria(categoria).map((operacao) => {
                const excecao = excecoes.find((e) => e.operacao === operacao) ?? null;
                const padrao = padraoDoGrupo(operacao);
                return (
                  <div
                    key={operacao}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 px-4 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-neutral-900">{DEFINICAO_OPERACOES[operacao].label}</p>
                      <p className="text-xs text-neutral-400">
                        Padrão do grupo: {padrao === null ? "não configurado (bloqueado)" : padrao ? "permitido" : "bloqueado"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {excecao ? (
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                            excecao.permitido ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                          }`}
                        >
                          {excecao.permitido ? "Permitido individualmente" : "Bloqueado individualmente"}
                        </span>
                      ) : (
                        <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-500">
                          Herdado do grupo
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={somenteLeitura}
                        onClick={() => onDefinirExcecao(estabelecimentoId, operacao, true)}
                        className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                      >
                        Permitir
                      </button>
                      <button
                        type="button"
                        disabled={somenteLeitura}
                        onClick={() => onDefinirExcecao(estabelecimentoId, operacao, false)}
                        className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                      >
                        Bloquear
                      </button>
                      {excecao ? (
                        <button
                          type="button"
                          disabled={somenteLeitura}
                          title="Remover exceção (voltar a herdar do grupo)"
                          onClick={() => onRemoverExcecao(estabelecimentoId, operacao)}
                          className="flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                        >
                          <RotateCcw className="size-3.5" strokeWidth={1.75} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
