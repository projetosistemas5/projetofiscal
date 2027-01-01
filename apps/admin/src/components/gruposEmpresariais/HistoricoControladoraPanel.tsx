import type { HistoricoControladoraGrupo } from "@/lib/gruposEmpresariais/types";
import { Panel } from "@/components/ui/Panel";
import { EmptyState } from "@/components/ui/EmptyState";
import { History } from "lucide-react";

interface HistoricoControladoraPanelProps {
  historico: HistoricoControladoraGrupo[];
  nomePorEstabelecimentoId: (id: string) => string;
}

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR");
}

/** Historico de alteracoes de controladora (secao 3 do pedido). */
export function HistoricoControladoraPanel({ historico, nomePorEstabelecimentoId }: HistoricoControladoraPanelProps) {
  if (historico.length === 0) {
    return (
      <Panel titulo="Histórico de controladora">
        <EmptyState titulo="Nenhuma alteração registrada" descricao="O histórico aparece aqui assim que uma controladora for definida ou trocada." icon={History} />
      </Panel>
    );
  }

  return (
    <Panel titulo="Histórico de controladora">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
              <th className="py-2 pr-4 font-medium">Controladora anterior</th>
              <th className="py-2 pr-4 font-medium">Nova controladora</th>
              <th className="py-2 pr-0 font-medium">Data</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {historico.map((item) => (
              <tr key={item.id}>
                <td className="py-2.5 pr-4 text-neutral-600">
                  {item.controladoraAnteriorId ? nomePorEstabelecimentoId(item.controladoraAnteriorId) : "— (nenhuma)"}
                </td>
                <td className="py-2.5 pr-4 font-medium text-neutral-900">{nomePorEstabelecimentoId(item.novaControladoraId)}</td>
                <td className="py-2.5 pr-0 text-neutral-500">{formatarDataHora(item.alteradoEm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
