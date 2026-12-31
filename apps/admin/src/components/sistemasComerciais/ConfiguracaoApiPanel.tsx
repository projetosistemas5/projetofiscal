"use client";

import { useState, type FormEvent } from "react";
import { Pencil, Globe } from "lucide-react";
import type { SistemaComercial } from "@/lib/sistemasComerciais/types";
import { LABEL_AMBIENTE_PERMITIDO_SISTEMA } from "@/lib/sistemasComerciais/types";
import { atualizarConfiguracaoApi } from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { Panel } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { Modal } from "@/components/ui/Modal";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { apresentarSituacaoIntegracao } from "./apresentacao";

function formatarData(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("pt-BR") : "—";
}

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-sm text-neutral-900">{valor}</p>
    </div>
  );
}

interface ConfiguracaoApiPanelProps {
  sistema: SistemaComercial;
  onAtualizado: (sistema: SistemaComercial) => void;
}

export function ConfiguracaoApiPanel({ sistema, onAtualizado }: ConfiguracaoApiPanelProps) {
  const [modalAberto, setModalAberto] = useState(false);
  const [urlBaseApi, setUrlBaseApi] = useState(sistema.urlBaseApi ?? "");
  const [situacaoIntegracao, setSituacaoIntegracao] = useState(sistema.situacaoIntegracao);
  const [erro, setErro] = useState<string | undefined>(undefined);
  const { notificarSucesso } = useToast();

  const apresentacao = apresentarSituacaoIntegracao(sistema.situacaoIntegracao);

  function abrirEdicao() {
    setUrlBaseApi(sistema.urlBaseApi ?? "");
    setSituacaoIntegracao(sistema.situacaoIntegracao);
    setErro(undefined);
    setModalAberto(true);
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    if (urlBaseApi.trim() !== "") {
      try {
        new URL(urlBaseApi.trim());
      } catch {
        setErro("Informe uma URL válida ou deixe em branco.");
        return;
      }
    }
    const atualizado = atualizarConfiguracaoApi(sistema.id, {
      urlBaseApi: urlBaseApi.trim() || undefined,
      situacaoIntegracao,
    });
    onAtualizado(atualizado);
    notificarSucesso("Configuração da API atualizada.");
    setModalAberto(false);
  }

  return (
    <Panel
      titulo="Configuração da API"
      acao={
        <button
          type="button"
          onClick={abrirEdicao}
          className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
        >
          <Pencil className="size-3.5" strokeWidth={1.75} />
          Editar
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Identificador do sistema" valor={sistema.identificadorInterno} />
        <div className="sm:col-span-2">
          <p className="text-xs text-neutral-500">URL-base da API</p>
          {sistema.urlBaseApi ? (
            <p className="flex items-center gap-1.5 text-sm text-neutral-900">
              <Globe className="size-3.5 text-neutral-400" strokeWidth={1.75} />
              {sistema.urlBaseApi}
            </p>
          ) : (
            <p className="text-sm text-neutral-400">Pendente de integração</p>
          )}
        </div>
        <Campo label="Ambiente permitido" valor={LABEL_AMBIENTE_PERMITIDO_SISTEMA[sistema.ambientePermitido]} />
        <div>
          <p className="text-xs text-neutral-500">Situação da integração</p>
          <div className="mt-1">
            <StatusPill label={apresentacao.label} tom={apresentacao.tom} />
          </div>
        </div>
        <Campo label="Data de criação" valor={new Date(sistema.criadoEm).toLocaleDateString("pt-BR")} />
        <Campo label="Última utilização (demonstrativa)" valor={formatarData(sistema.ultimaAtividadeEm)} />
      </div>
      <p className="mt-4 text-xs text-neutral-400">
        A URL-base é apenas informativa nesta etapa — nenhuma chamada HTTP real é feita a partir dela.
      </p>

      <Modal aberto={modalAberto} titulo="Editar configuração da API" onFechar={() => setModalAberto(false)} largura="sm">
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="URL-base da API" erro={erro} hint="Opcional e somente informativa">
            <Input value={urlBaseApi} onChange={(e) => setUrlBaseApi(e.target.value)} invalido={!!erro} placeholder="https://..." />
          </FormField>
          <FormField label="Situação da integração" obrigatorio>
            <Select
              value={situacaoIntegracao}
              onChange={(e) => setSituacaoIntegracao(e.target.value as SistemaComercial["situacaoIntegracao"])}
            >
              <option value="pendente">Pendente de integração</option>
              <option value="ativa">Ativa</option>
              <option value="inativa">Inativa</option>
            </Select>
          </FormField>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalAberto(false)}
              className="rounded-lg border border-neutral-200 px-3.5 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              Cancelar
            </button>
            <button type="submit" className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700">
              Salvar
            </button>
          </div>
        </form>
      </Modal>
    </Panel>
  );
}
