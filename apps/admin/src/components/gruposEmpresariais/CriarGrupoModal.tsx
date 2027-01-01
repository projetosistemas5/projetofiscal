"use client";

import { useState } from "react";
import type { GrupoEmpresarial } from "@/lib/gruposEmpresariais/types";
import { criarGrupo } from "@/lib/gruposEmpresariais/gruposEmpresariaisService";
import { Modal } from "@/components/ui/Modal";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";

interface CriarGrupoModalProps {
  aberto: boolean;
  onFechar: () => void;
  onCriado: (grupo: GrupoEmpresarial) => void;
}

/** Modal de criacao rapida de grupo (secao 2 do pedido) - usado tanto pelo "+" do formulario de estabelecimento quanto pela listagem de Grupos empresariais. */
export function CriarGrupoModal({ aberto, onFechar, onCriado }: CriarGrupoModalProps) {
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [erro, setErro] = useState("");
  const { notificarSucesso } = useToast();

  function handleFechar() {
    setNome("");
    setDescricao("");
    setErro("");
    onFechar();
  }

  function handleCriar() {
    if (nome.trim().length < 3) {
      setErro("Informe um nome com pelo menos 3 caracteres.");
      return;
    }
    const grupo = criarGrupo({ nome: nome.trim(), descricao: descricao.trim() || undefined });
    notificarSucesso("Grupo empresarial criado.");
    onCriado(grupo);
    handleFechar();
  }

  return (
    <Modal aberto={aberto} titulo="Criar novo grupo empresarial" onFechar={handleFechar} largura="sm">
      <div className="space-y-4">
        <FormField label="Nome do grupo" obrigatorio erro={erro}>
          <Input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Grupo Exemplo"
            autoFocus
            invalido={!!erro}
          />
        </FormField>
        <FormField label="Descrição" hint="Opcional">
          <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </FormField>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleFechar}
            className="rounded-lg border border-neutral-200 px-3.5 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleCriar}
            className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            Criar grupo
          </button>
        </div>
      </div>
    </Modal>
  );
}
