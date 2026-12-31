import type { EmissaoResumo } from "@/lib/types";
import { BadgeStatus } from "@/components/ui/Badge";

function truncarChave(chave: string): string {
  return `${chave.slice(0, 8)}…${chave.slice(-6)}`;
}

function formatarValor(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function UltimasEmissoesTable({ dados }: { dados: EmissaoResumo[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
            <th className="py-2 pr-4 font-medium">Chave de acesso</th>
            <th className="py-2 pr-4 font-medium">Estabelecimento</th>
            <th className="py-2 pr-4 font-medium">Status</th>
            <th className="py-2 pr-4 font-medium">Valor</th>
            <th className="py-2 pr-0 font-medium">Emitido em</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {dados.map((emissao) => (
            <tr key={emissao.id}>
              <td className="py-2.5 pr-4 font-mono text-xs text-neutral-600">{truncarChave(emissao.chaveAcesso)}</td>
              <td className="py-2.5 pr-4 text-neutral-700">{emissao.estabelecimento}</td>
              <td className="py-2.5 pr-4">
                <BadgeStatus status={emissao.status} />
              </td>
              <td className="py-2.5 pr-4 text-neutral-700">{formatarValor(emissao.valor)}</td>
              <td className="py-2.5 pr-0 text-neutral-500">{emissao.emitidoEm}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
