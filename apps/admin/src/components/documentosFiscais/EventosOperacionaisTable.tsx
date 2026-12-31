import Link from "next/link";
import type { EventoOperacional } from "@/lib/documentosFiscais/calculos";

const LABEL_TIPO_EVENTO: Record<EventoOperacional["tipo"], string> = {
  recebimento: "Solicitação recebida",
  autorizacao: "Autorizado",
  rejeicao: "Rejeitado",
  pendente: "Aguardando retorno",
  erro_comunicacao: "Erro de comunicação",
  situacao_desconhecida: "Situação desconhecida",
  cancelamento: "Cancelamento confirmado",
};

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

interface EventosOperacionaisTableProps {
  eventos: EventoOperacional[];
  nomeEmpresa: (id: string) => string;
  nomeEstabelecimento: (id: string) => string;
  nomeSistemaComercial: (id: string) => string;
}

export function EventosOperacionaisTable({
  eventos,
  nomeEmpresa,
  nomeEstabelecimento,
  nomeSistemaComercial,
}: EventosOperacionaisTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
            <th className="py-2 pr-4 font-medium">Data/hora</th>
            <th className="py-2 pr-4 font-medium">Tipo de evento</th>
            <th className="py-2 pr-4 font-medium">Documento</th>
            <th className="py-2 pr-4 font-medium">Empresa / Estabelecimento</th>
            <th className="py-2 pr-4 font-medium">Sistema comercial</th>
            <th className="py-2 pr-4 font-medium">Resultado</th>
            <th className="py-2 pr-0 font-medium" />
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {eventos.map((evento) => (
            <tr key={evento.id}>
              <td className="py-2.5 pr-4 text-neutral-500">{formatarDataHora(evento.dataHora)}</td>
              <td className="py-2.5 pr-4 text-neutral-700">
                {LABEL_TIPO_EVENTO[evento.tipo]}
                {evento.origem === "evento_real" ? (
                  <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500">registrado</span>
                ) : (
                  <span className="ml-2 rounded-full bg-neutral-50 px-2 py-0.5 text-[11px] text-neutral-400">reconstruído</span>
                )}
              </td>
              <td className="py-2.5 pr-4 font-mono text-xs text-neutral-600">{evento.documentoId}</td>
              <td className="py-2.5 pr-4 text-neutral-700">
                <p>{nomeEstabelecimento(evento.estabelecimentoId)}</p>
                <p className="text-xs text-neutral-400">{nomeEmpresa(evento.empresaId)}</p>
              </td>
              <td className="py-2.5 pr-4 text-neutral-700">{nomeSistemaComercial(evento.sistemaComercialId)}</td>
              <td className="py-2.5 pr-4 max-w-xs truncate text-neutral-500" title={evento.descricao}>
                {evento.descricao}
              </td>
              <td className="py-2.5 pr-0 text-right">
                <Link href={`/documentos/${evento.documentoId}`} className="text-xs font-medium text-brand-600 hover:underline">
                  Ver documento
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
