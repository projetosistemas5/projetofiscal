import { ScrollText } from "lucide-react";
import type { EventoAdministrativoGrupo } from "@/lib/gruposEmpresariais/historicoAdministrativoGrupo";
import { Panel } from "@/components/ui/Panel";
import { EmptyState } from "@/components/ui/EmptyState";

const LABEL_TIPO_EVENTO: Record<EventoAdministrativoGrupo["tipo"], string> = {
  criacao_grupo: "Criação do grupo",
  alteracao_dados_grupo: "Alteração de dados",
  inclusao_integrante: "Inclusão de integrante",
  remocao_integrante: "Remoção de integrante",
  arquivamento: "Arquivamento",
  reativacao: "Reativação",
  permissao_padrao_alterada: "Permissão padrão alterada",
  excecao_individual_alterada: "Exceção individual alterada",
};

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR");
}

/**
 * Trilha de auditoria GERAL do grupo (secao 12) - complementa, nunca
 * substitui, o Histórico de controladora (ver HistoricoControladoraPanel):
 * aquele tem semântica própria (só trocas efetivas de controladora); este
 * cobre todo o resto dos eventos administrativos pedidos.
 */
export function EventosAdministrativosPanel({ eventos }: { eventos: EventoAdministrativoGrupo[] }) {
  if (eventos.length === 0) {
    return (
      <Panel titulo="Eventos administrativos">
        <EmptyState
          titulo="Nenhum evento registrado"
          descricao="Criação, alterações, vínculos e permissões do grupo aparecem aqui conforme acontecem."
          icon={ScrollText}
        />
      </Panel>
    );
  }

  return (
    <Panel titulo="Eventos administrativos">
      <p className="mb-3 text-xs text-neutral-400">
        Este painel não registra "quem" realizou a ação: o painel ainda não tem autenticação de usuário (sem login,
        sem sessão) - ver divergência no relatório da reestruturação.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-xs tracking-wide text-neutral-500 uppercase">
              <th className="py-2 pr-4 font-medium">Evento</th>
              <th className="py-2 pr-4 font-medium">Descrição</th>
              <th className="py-2 pr-0 font-medium">Data</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {eventos.map((evento) => (
              <tr key={evento.id}>
                <td className="py-2.5 pr-4 font-medium text-neutral-900 whitespace-nowrap">{LABEL_TIPO_EVENTO[evento.tipo]}</td>
                <td className="py-2.5 pr-4 text-neutral-600">{evento.descricao}</td>
                <td className="py-2.5 pr-0 text-neutral-500 whitespace-nowrap">{formatarDataHora(evento.ocorridoEm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
