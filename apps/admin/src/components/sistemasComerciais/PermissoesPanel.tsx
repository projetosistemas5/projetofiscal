"use client";

import { Check } from "lucide-react";
import type { PermissaoSistema, SistemaComercial } from "@/lib/sistemasComerciais/types";
import { LABEL_PERMISSAO_SISTEMA } from "@/lib/sistemasComerciais/types";
import { atualizarPermissoes } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { Panel } from "@/components/ui/Panel";
import { useToast } from "@/components/ui/ToastProvider";

const TODAS_PERMISSOES: PermissaoSistema[] = [
  "emitir_nfce",
  "consultar_documentos",
  "consultar_situacao_documentos",
  "solicitar_cancelamento",
  "consultar_eventos",
  "consultar_estabelecimentos_autorizados",
];

interface PermissoesPanelProps {
  sistema: SistemaComercial;
  onAtualizado: (sistema: SistemaComercial) => void;
}

/**
 * Permissoes demonstrativas (secao 9 do pedido) - so administram uma lista de
 * chaves no cadastro do sistema comercial. NAO implementam nenhuma
 * autorizacao real no backend; servem apenas para preparar a estrutura
 * conceitual que uma futura API de autorizacao real podera consumir.
 */
export function PermissoesPanel({ sistema, onAtualizado }: PermissoesPanelProps) {
  const { notificarSucesso } = useToast();

  function alternar(permissao: PermissaoSistema) {
    const jaConcedida = sistema.permissoes.includes(permissao);
    const novaLista = jaConcedida
      ? sistema.permissoes.filter((p) => p !== permissao)
      : [...sistema.permissoes, permissao];
    const atualizado = atualizarPermissoes(sistema.id, novaLista);
    onAtualizado(atualizado);
    notificarSucesso(jaConcedida ? "Permissão removida." : "Permissão concedida.");
  }

  return (
    <Panel titulo="Permissões demonstrativas">
      <p className="mb-3 text-xs text-neutral-400">
        Estrutura conceitual para futura autorização real — marcar/desmarcar aqui não concede nenhum acesso de fato no backend.
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {TODAS_PERMISSOES.map((permissao) => {
          const concedida = sistema.permissoes.includes(permissao);
          return (
            <button
              key={permissao}
              type="button"
              onClick={() => alternar(permissao)}
              className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                concedida ? "border-brand-200 bg-brand-50/50 text-brand-800" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"
              }`}
            >
              <span
                className={`flex size-4.5 shrink-0 items-center justify-center rounded border ${
                  concedida ? "border-brand-600 bg-brand-600" : "border-neutral-300 bg-white"
                }`}
              >
                {concedida ? <Check className="size-3 text-white" strokeWidth={3} /> : null}
              </span>
              {LABEL_PERMISSAO_SISTEMA[permissao]}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
