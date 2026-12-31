"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, Plus, Ban } from "lucide-react";
import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";
import { LABEL_AMBIENTE_FISCAL } from "@/lib/cadastros/types";
import type { CredencialAcesso } from "@/lib/sistemasComerciais/types";
import { gerarCredencial, revogarCredencial } from "@/lib/sistemasComerciais/credenciaisService";
import { calcularSituacaoCredencial } from "@/lib/sistemasComerciais/derivacoes";
import { credencialSchema, type CredencialFormInput } from "@/lib/sistemasComerciais/schemas";
import { Panel } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { apresentarSituacaoCredencial } from "./apresentacao";

const AMBIENTES: AmbienteFiscalConfig[] = ["homologacao", "producao"];

interface CredenciaisPanelProps {
  sistemaComercialId: string;
  credenciais: CredencialAcesso[];
  onAtualizado: (credencial: CredencialAcesso) => void;
}

export function CredenciaisPanel({ sistemaComercialId, credenciais, onAtualizado }: CredenciaisPanelProps) {
  const [modalGerar, setModalGerar] = useState(false);
  const [credencialParaRevogar, setCredencialParaRevogar] = useState<CredencialAcesso | null>(null);
  const [valores, setValores] = useState<{ identificacao: string; ambiente: AmbienteFiscalConfig; expiraEm: string }>({
    identificacao: "",
    ambiente: "homologacao",
    expiraEm: "",
  });
  const [erros, setErros] = useState<Record<string, string>>({});
  const { notificarSucesso } = useToast();

  function abrirGerar() {
    setValores({ identificacao: "", ambiente: "homologacao", expiraEm: "" });
    setErros({});
    setModalGerar(true);
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const resultado = credencialSchema.safeParse(valores);
    if (!resultado.success) {
      const novosErros: Record<string, string> = {};
      for (const issue of resultado.error.issues) novosErros[issue.path.join(".")] = issue.message;
      setErros(novosErros);
      return;
    }
    const gerada = gerarCredencial(sistemaComercialId, {
      identificacao: resultado.data.identificacao,
      ambiente: resultado.data.ambiente,
      expiraEm: resultado.data.expiraEm ? resultado.data.expiraEm : null,
    });
    onAtualizado(gerada);
    notificarSucesso("Credencial gerada (valor fictício de demonstração).");
    setModalGerar(false);
  }

  function handleRevogar() {
    if (!credencialParaRevogar) return;
    const atualizada = revogarCredencial(credencialParaRevogar.id);
    if (atualizada) {
      onAtualizado(atualizada);
      notificarSucesso("Credencial revogada.");
    }
    setCredencialParaRevogar(null);
  }

  return (
    <Panel
      titulo="Credenciais de acesso"
      acao={
        <button
          type="button"
          onClick={abrirGerar}
          className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
        >
          <Plus className="size-3.5" strokeWidth={1.75} />
          Gerar credencial
        </button>
      }
    >
      <p className="mb-3 text-xs text-neutral-400">
        Valores fictícios de demonstração, sempre exibidos mascarados — nunca utilizáveis como credencial real. A implementação real
        (geração segura, hash, rotação e auditoria) deverá ocorrer no backend.
      </p>
      {credenciais.length === 0 ? (
        <p className="rounded-lg border border-dashed border-neutral-200 px-4 py-6 text-center text-sm text-neutral-500">
          Nenhuma credencial gerada para este sistema ainda.
        </p>
      ) : (
        <div className="space-y-2.5">
          {credenciais.map((credencial) => {
            const situacao = calcularSituacaoCredencial(credencial);
            const apresentacao = apresentarSituacaoCredencial(situacao);
            return (
              <div key={credencial.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 px-4 py-3">
                <div className="flex items-start gap-3">
                  <KeyRound className="mt-0.5 size-4 shrink-0 text-neutral-400" strokeWidth={1.75} />
                  <div>
                    <p className="text-sm font-medium text-neutral-900">{credencial.identificacao}</p>
                    <p className="font-mono text-xs text-neutral-500">
                      {LABEL_AMBIENTE_FISCAL[credencial.ambiente]} · {credencial.valorMascarado}
                    </p>
                    <p className="text-xs text-neutral-400">
                      Criada em {new Date(credencial.criadoEm).toLocaleDateString("pt-BR")}
                      {credencial.expiraEm ? ` · expira em ${new Date(credencial.expiraEm).toLocaleDateString("pt-BR")}` : ""}
                    </p>
                    <div className="mt-1">
                      <StatusPill label={apresentacao.label} tom={apresentacao.tom} />
                    </div>
                  </div>
                </div>
                {situacao !== "revogada" ? (
                  <button
                    type="button"
                    onClick={() => setCredencialParaRevogar(credencial)}
                    className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                  >
                    <Ban className="size-3.5" strokeWidth={1.75} />
                    Revogar
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <Modal aberto={modalGerar} titulo="Gerar credencial de demonstração" onFechar={() => setModalGerar(false)} largura="sm">
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Identificação" obrigatorio erro={erros["identificacao"]}>
            <Input
              value={valores.identificacao}
              onChange={(e) => setValores((v) => ({ ...v, identificacao: e.target.value }))}
              invalido={!!erros["identificacao"]}
              placeholder="Ex.: Chave de produção — loja matriz"
            />
          </FormField>
          <FormField label="Ambiente" obrigatorio>
            <Select
              value={valores.ambiente}
              onChange={(e) => setValores((v) => ({ ...v, ambiente: e.target.value as AmbienteFiscalConfig }))}
            >
              {AMBIENTES.map((ambiente) => (
                <option key={ambiente} value={ambiente}>
                  {LABEL_AMBIENTE_FISCAL[ambiente]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Data de expiração" hint="Opcional - deixe em branco para não expirar">
            <Input type="date" value={valores.expiraEm} onChange={(e) => setValores((v) => ({ ...v, expiraEm: e.target.value }))} />
          </FormField>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalGerar(false)}
              className="rounded-lg border border-neutral-200 px-3.5 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              Cancelar
            </button>
            <button type="submit" className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700">
              Gerar
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        aberto={credencialParaRevogar !== null}
        titulo="Revogar credencial"
        descricao="Esta ação é permanente nesta demonstração — a credencial revogada não pode voltar a ficar ativa. Confirma a revogação?"
        rotuloConfirmar="Revogar"
        tom="perigo"
        onConfirmar={handleRevogar}
        onCancelar={() => setCredencialParaRevogar(null)}
      />
    </Panel>
  );
}
