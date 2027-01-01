import { Search } from "lucide-react";
import type { Empresa, Estabelecimento } from "@/lib/cadastros/types";
import { LABEL_AMBIENTE_FISCAL, type AmbienteFiscalConfig } from "@/lib/cadastros/types";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import { LABEL_STATUS } from "@/components/ui/Badge";
import type { StatusDocumentoFiscal } from "@/lib/types";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Panel } from "@/components/ui/Panel";
import type { FiltrosOperacionais } from "@/lib/documentosFiscais/calculos";

/**
 * Barra de filtros ÚNICA, reaproveitada pelo Dashboard operacional, pela
 * listagem de Documentos Fiscais, por Falhas e Ocorrências e por Eventos e
 * Histórico (evita duplicar a mesma marcação de filtros 4 vezes). Cada tela
 * decide quais campos mostrar via `camposVisiveis`.
 */
interface FiltrosOperacionaisBarProps {
  filtros: FiltrosOperacionais;
  onMudar: (filtros: FiltrosOperacionais) => void;
  empresas: Empresa[];
  estabelecimentos: Estabelecimento[];
  sistemasComerciais: SistemaComercial[];
  camposVisiveis?: {
    busca?: boolean;
    periodo?: boolean;
    empresa?: boolean;
    estabelecimento?: boolean;
    sistemaComercial?: boolean;
    ambiente?: boolean;
    status?: boolean;
  };
  placeholderBusca?: string;
}

export function FiltrosOperacionaisBar({
  filtros,
  onMudar,
  empresas,
  estabelecimentos,
  sistemasComerciais,
  camposVisiveis = {},
  placeholderBusca = "Buscar por número ou chave de acesso",
}: FiltrosOperacionaisBarProps) {
  const mostrar = {
    busca: camposVisiveis.busca ?? true,
    periodo: camposVisiveis.periodo ?? true,
    empresa: camposVisiveis.empresa ?? true,
    estabelecimento: camposVisiveis.estabelecimento ?? true,
    sistemaComercial: camposVisiveis.sistemaComercial ?? true,
    ambiente: camposVisiveis.ambiente ?? true,
    status: camposVisiveis.status ?? true,
  };

  // Nota: Estabelecimento (cadastros) nao tem mais empresaId (reestruturacao
  // arquitetural pos-Etapa 5) - o filtro por empresa aqui e independente
  // (campo proprio de DocumentoFiscal/FiltrosOperacionais, ver
  // src/lib/documentosFiscais/types.ts), entao nao ha mais como estreitar a
  // lista de estabelecimentos a partir dele; o select mostra todos.
  const estabelecimentosDaEmpresa = estabelecimentos;

  function atualizar(parcial: Partial<FiltrosOperacionais>) {
    onMudar({ ...filtros, ...parcial });
  }

  return (
    <Panel titulo="Filtros">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {mostrar.busca && (
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" strokeWidth={1.75} />
            <Input
              value={filtros.busca ?? ""}
              onChange={(e) => atualizar({ busca: e.target.value })}
              placeholder={placeholderBusca}
              className="pl-9"
            />
          </div>
        )}
        {mostrar.periodo && (
          <>
            <Input
              type="date"
              value={filtros.periodoInicio?.slice(0, 10) ?? ""}
              onChange={(e) => atualizar({ periodoInicio: e.target.value ? `${e.target.value}T00:00:00.000Z` : undefined })}
              aria-label="Período inicial"
            />
            <Input
              type="date"
              value={filtros.periodoFim?.slice(0, 10) ?? ""}
              onChange={(e) => atualizar({ periodoFim: e.target.value ? `${e.target.value}T23:59:59.999Z` : undefined })}
              aria-label="Período final"
            />
          </>
        )}
        {mostrar.empresa && (
          <Select
            value={filtros.empresaId ?? ""}
            onChange={(e) => atualizar({ empresaId: e.target.value || undefined, estabelecimentoId: undefined })}
          >
            <option value="">Todas as empresas</option>
            {empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.razaoSocial}
              </option>
            ))}
          </Select>
        )}
        {mostrar.estabelecimento && (
          <Select value={filtros.estabelecimentoId ?? ""} onChange={(e) => atualizar({ estabelecimentoId: e.target.value || undefined })}>
            <option value="">Todos os estabelecimentos</option>
            {estabelecimentosDaEmpresa.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nomeFantasia}
              </option>
            ))}
          </Select>
        )}
        {mostrar.sistemaComercial && (
          <Select
            value={filtros.sistemaComercialId ?? ""}
            onChange={(e) => atualizar({ sistemaComercialId: e.target.value || undefined })}
          >
            <option value="">Todos os sistemas comerciais</option>
            {sistemasComerciais.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </Select>
        )}
        {mostrar.ambiente && (
          <Select
            value={filtros.ambiente ?? ""}
            onChange={(e) => atualizar({ ambiente: (e.target.value || undefined) as AmbienteFiscalConfig | undefined })}
          >
            <option value="">Todos os ambientes</option>
            {Object.entries(LABEL_AMBIENTE_FISCAL).map(([valor, label]) => (
              <option key={valor} value={valor}>
                {label}
              </option>
            ))}
          </Select>
        )}
        {mostrar.status && (
          <Select
            value={filtros.status ?? ""}
            onChange={(e) => atualizar({ status: (e.target.value || undefined) as StatusDocumentoFiscal | undefined })}
          >
            <option value="">Todas as situações</option>
            {Object.entries(LABEL_STATUS).map(([valor, label]) => (
              <option key={valor} value={valor}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </div>
    </Panel>
  );
}
