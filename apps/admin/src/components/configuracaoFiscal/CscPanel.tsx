"use client";

import { useState, type FormEvent } from "react";
import { Pencil, KeyRound } from "lucide-react";
import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";
import { LABEL_AMBIENTE_FISCAL } from "@/lib/cadastros/types";
import type { ConfiguracaoCsc } from "@/lib/configuracaoFiscal/types";
import { salvarCsc } from "@/lib/configuracaoFiscal/cscService";
import { cscSchema, type CscFormInput } from "@/lib/configuracaoFiscal/schemas";
import { Panel } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { Modal } from "@/components/ui/Modal";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { apresentarSituacaoCsc } from "./apresentacao";

function mascararToken(token: string): string {
  if (token.length <= 6) return "••••••";
  return `${token.slice(0, 4)}${"•".repeat(Math.max(4, token.length - 6))}${token.slice(-2)}`;
}

const AMBIENTES: AmbienteFiscalConfig[] = ["homologacao", "producao"];

interface CscPanelProps {
  estabelecimentoId: string;
  ambienteAtual: AmbienteFiscalConfig;
  cscs: ConfiguracaoCsc[];
  onAtualizado: (csc: ConfiguracaoCsc) => void;
}

export function CscPanel({ estabelecimentoId, ambienteAtual, cscs, onAtualizado }: CscPanelProps) {
  const [ambienteEmEdicao, setAmbienteEmEdicao] = useState<AmbienteFiscalConfig | null>(null);
  const [valores, setValores] = useState<CscFormInput>({ identificacao: "", tokenDemonstracao: "", situacao: "configurado" });
  const [erros, setErros] = useState<Record<string, string>>({});
  const { notificarSucesso } = useToast();

  function porAmbiente(ambiente: AmbienteFiscalConfig): ConfiguracaoCsc | undefined {
    return cscs.find((c) => c.ambiente === ambiente);
  }

  function abrirEdicao(ambiente: AmbienteFiscalConfig) {
    const atual = porAmbiente(ambiente);
    setValores({
      identificacao: atual?.identificacao ?? "",
      tokenDemonstracao: atual?.tokenDemonstracao ?? "",
      situacao: atual?.situacao ?? "configurado",
    });
    setErros({});
    setAmbienteEmEdicao(ambiente);
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    if (!ambienteEmEdicao) return;
    const resultado = cscSchema.safeParse(valores);
    if (!resultado.success) {
      const novosErros: Record<string, string> = {};
      for (const issue of resultado.error.issues) novosErros[issue.path.join(".")] = issue.message;
      setErros(novosErros);
      return;
    }
    const salvo = salvarCsc(estabelecimentoId, ambienteEmEdicao, resultado.data);
    onAtualizado(salvo);
    notificarSucesso("Configuração de CSC salva (dado fictício de demonstração).");
    setAmbienteEmEdicao(null);
  }

  return (
    <Panel titulo="CSC — Código de Segurança do Contribuinte">
      <div className="space-y-3">
        {AMBIENTES.map((ambiente) => {
          const csc = porAmbiente(ambiente);
          const apresentacao = apresentarSituacaoCsc(csc?.situacao ?? null);
          return (
            <div
              key={ambiente}
              className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
                ambiente === ambienteAtual ? "border-brand-200 bg-brand-50/40" : "border-neutral-200"
              }`}
            >
              <div className="flex items-start gap-3">
                <KeyRound className="mt-0.5 size-4 shrink-0 text-neutral-400" strokeWidth={1.75} />
                <div>
                  <p className="text-sm font-medium text-neutral-900">
                    {LABEL_AMBIENTE_FISCAL[ambiente]}
                    {ambiente === ambienteAtual ? <span className="ml-1.5 text-xs font-normal text-brand-700">(ambiente atual)</span> : null}
                  </p>
                  {csc ? (
                    <p className="font-mono text-xs text-neutral-500">
                      ID {csc.identificacao} · token {mascararToken(csc.tokenDemonstracao)}
                    </p>
                  ) : (
                    <p className="text-xs text-neutral-500">Nenhum CSC configurado para este ambiente.</p>
                  )}
                  <div className="mt-1">
                    <StatusPill label={apresentacao.label} tom={apresentacao.tom} />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => abrirEdicao(ambiente)}
                className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
              >
                <Pencil className="size-3.5" strokeWidth={1.75} />
                {csc ? "Editar" : "Configurar"}
              </button>
            </div>
          );
        })}
      </div>

      <Modal
        aberto={ambienteEmEdicao !== null}
        titulo={`CSC — ${ambienteEmEdicao ? LABEL_AMBIENTE_FISCAL[ambienteEmEdicao] : ""}`}
        onFechar={() => setAmbienteEmEdicao(null)}
        largura="sm"
      >
        <p className="mb-4 text-xs text-neutral-500">Valor fictício de demonstração — nunca um CSC real. Nenhuma comunicação com a SEFAZ.</p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Identificação do CSC" obrigatorio erro={erros["identificacao"]}>
            <Input
              value={valores.identificacao}
              onChange={(e) => setValores((v) => ({ ...v, identificacao: e.target.value }))}
              invalido={!!erros["identificacao"]}
              placeholder="Ex.: 000001"
            />
          </FormField>
          <FormField label="Código/token" obrigatorio erro={erros["tokenDemonstracao"]} hint="Será mascarado na interface">
            <Input
              value={valores.tokenDemonstracao}
              onChange={(e) => setValores((v) => ({ ...v, tokenDemonstracao: e.target.value }))}
              invalido={!!erros["tokenDemonstracao"]}
            />
          </FormField>
          <FormField label="Situação" obrigatorio>
            <Select
              value={valores.situacao}
              onChange={(e) => setValores((v) => ({ ...v, situacao: e.target.value as CscFormInput["situacao"] }))}
            >
              <option value="configurado">Configurado</option>
              <option value="inativo">Inativo</option>
            </Select>
          </FormField>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setAmbienteEmEdicao(null)}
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
