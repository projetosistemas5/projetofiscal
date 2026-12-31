"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { Empresa } from "@/lib/cadastros/types";
import type { SistemaComercial, SistemaComercialFormValues } from "@/lib/sistemasComerciais/types";
import {
  sistemaComercialSchema,
  type SistemaComercialFormInput,
} from "@/lib/sistemasComerciais/schemas";
import {
  criarSistemaComercial,
  atualizarSistemaComercial,
  IdentificadorJaCadastradoError,
} from "@/lib/sistemasComerciais/sistemasComerciaisService";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Panel } from "@/components/ui/Panel";
import { useToast } from "@/components/ui/ToastProvider";

function valoresIniciais(sistema?: SistemaComercial | null): SistemaComercialFormInput {
  if (sistema) {
    return {
      nome: sistema.nome,
      identificadorInterno: sistema.identificadorInterno,
      descricao: sistema.descricao ?? "",
      empresaId: sistema.empresaId,
      situacao: sistema.situacao,
      ambientePermitido: sistema.ambientePermitido,
      observacoes: sistema.observacoes ?? "",
    };
  }
  return {
    nome: "",
    identificadorInterno: "",
    descricao: "",
    empresaId: "",
    situacao: "ativo",
    ambientePermitido: "homologacao",
    observacoes: "",
  };
}

function extrairErros(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const issue of issues) {
    const chave = issue.path.join(".");
    if (!erros[chave]) erros[chave] = issue.message;
  }
  return erros;
}

interface SistemaComercialFormProps {
  empresas: Empresa[];
  sistemaInicial?: SistemaComercial | null;
  onSalvo: (sistema: SistemaComercial) => void;
  onCancelar: () => void;
}

export function SistemaComercialForm({ empresas, sistemaInicial, onSalvo, onCancelar }: SistemaComercialFormProps) {
  const [valores, setValores] = useState<SistemaComercialFormInput>(() => valoresIniciais(sistemaInicial));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const { notificarSucesso, notificarErro } = useToast();

  const empresasOrdenadas = useMemo(
    () => [...empresas].sort((a, b) => a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR")),
    [empresas],
  );

  function atualizarCampo<K extends keyof SistemaComercialFormInput>(campo: K, valor: SistemaComercialFormInput[K]) {
    setValores((atual) => ({ ...atual, [campo]: valor }));
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const resultado = sistemaComercialSchema.safeParse(valores);
    if (!resultado.success) {
      setErros(extrairErros(resultado.error.issues));
      notificarErro("Revise os campos destacados antes de salvar.");
      return;
    }
    setErros({});
    setEnviando(true);
    try {
      const normalizado: SistemaComercialFormValues = resultado.data;
      const sistema = sistemaInicial
        ? atualizarSistemaComercial(sistemaInicial.id, normalizado)
        : criarSistemaComercial(normalizado);
      notificarSucesso(sistemaInicial ? "Sistema comercial atualizado com sucesso." : "Sistema comercial cadastrado com sucesso.");
      onSalvo(sistema);
    } catch (erro) {
      if (erro instanceof IdentificadorJaCadastradoError) {
        setErros((atual) => ({ ...atual, identificadorInterno: erro.message }));
        notificarErro(erro.message);
      } else {
        notificarErro(erro instanceof Error ? erro.message : "Não foi possível salvar o sistema comercial.");
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Panel titulo="Dados do sistema comercial">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Nome do sistema" obrigatorio erro={erros["nome"]}>
            <Input value={valores.nome} onChange={(e) => atualizarCampo("nome", e.target.value)} invalido={!!erros["nome"]} />
          </FormField>
          <FormField
            label="Identificador interno"
            obrigatorio
            erro={erros["identificadorInterno"]}
            hint="Único, em minúsculas (ex.: erp-perfumaria-essencia)"
          >
            <Input
              value={valores.identificadorInterno}
              onChange={(e) => atualizarCampo("identificadorInterno", e.target.value)}
              invalido={!!erros["identificadorInterno"]}
              disabled={!!sistemaInicial}
            />
          </FormField>
          <FormField label="Descrição" className="sm:col-span-2" hint="Opcional">
            <Input value={valores.descricao} onChange={(e) => atualizarCampo("descricao", e.target.value)} />
          </FormField>
          <FormField label="Empresa responsável" obrigatorio erro={erros["empresaId"]} className="sm:col-span-2">
            <Select
              value={valores.empresaId}
              onChange={(e) => atualizarCampo("empresaId", e.target.value)}
              invalido={!!erros["empresaId"]}
            >
              <option value="">Selecione a empresa</option>
              {empresasOrdenadas.map((empresa) => (
                <option key={empresa.id} value={empresa.id}>
                  {empresa.razaoSocial}
                  {empresa.situacao === "inativo" ? " (inativa)" : ""}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Situação" obrigatorio>
            <Select
              value={valores.situacao}
              onChange={(e) => atualizarCampo("situacao", e.target.value as SistemaComercialFormInput["situacao"])}
            >
              <option value="ativo">Ativo</option>
              <option value="inativo">Inativo</option>
            </Select>
          </FormField>
          <FormField label="Ambiente permitido" obrigatorio>
            <Select
              value={valores.ambientePermitido}
              onChange={(e) =>
                atualizarCampo("ambientePermitido", e.target.value as SistemaComercialFormInput["ambientePermitido"])
              }
            >
              <option value="homologacao">Homologação</option>
              <option value="producao">Produção</option>
              <option value="ambos">Homologação e produção</option>
            </Select>
          </FormField>
          <FormField label="Observações administrativas" className="sm:col-span-2" hint="Opcional">
            <Input value={valores.observacoes} onChange={(e) => atualizarCampo("observacoes", e.target.value)} />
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
        <button
          type="submit"
          disabled={enviando}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {sistemaInicial ? "Salvar alterações" : "Cadastrar sistema"}
        </button>
      </div>
    </form>
  );
}
