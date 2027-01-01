"use client";

import { useState, type FormEvent } from "react";
import type { GrupoEmpresarial } from "@/lib/gruposEmpresariais/types";
import { atualizarGrupo } from "@/lib/gruposEmpresariais/gruposEmpresariaisService";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { useToast } from "@/components/ui/ToastProvider";

interface GrupoEmpresarialFormProps {
  grupo: GrupoEmpresarial;
  onSalvo: (grupo: GrupoEmpresarial) => void;
  onCancelar: () => void;
}

export function GrupoEmpresarialForm({ grupo, onSalvo, onCancelar }: GrupoEmpresarialFormProps) {
  const [nome, setNome] = useState(grupo.nome);
  const [descricao, setDescricao] = useState(grupo.descricao ?? "");
  const [erro, setErro] = useState("");
  const { notificarSucesso, notificarErro } = useToast();

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    if (nome.trim().length < 3) {
      setErro("Informe um nome com pelo menos 3 caracteres.");
      return;
    }
    setErro("");
    try {
      const atualizado = atualizarGrupo(grupo.id, { nome: nome.trim(), descricao: descricao.trim() || undefined });
      notificarSucesso("Grupo empresarial atualizado com sucesso.");
      onSalvo(atualizado);
    } catch (erroCapturado) {
      notificarErro(erroCapturado instanceof Error ? erroCapturado.message : "Não foi possível salvar o grupo.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Panel titulo="Identificação do grupo">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Nome do grupo" obrigatorio erro={erro}>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} invalido={!!erro} />
          </FormField>
          <FormField label="Descrição" hint="Opcional">
            <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </FormField>
        </div>
      </Panel>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancelar}
          className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Cancelar
        </button>
        <button type="submit" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
          Salvar alterações
        </button>
      </div>
    </form>
  );
}
