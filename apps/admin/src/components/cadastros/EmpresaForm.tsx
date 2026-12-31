"use client";

import { useState, type FormEvent } from "react";
import type { Empresa, EmpresaFormValues } from "@/lib/cadastros/types";
import { empresaSchema, normalizarEmpresa, type EmpresaFormInput } from "@/lib/cadastros/schemas";
import { criarEmpresa, atualizarEmpresa } from "@/lib/cadastros/empresasService";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { formatarCep, formatarTelefone } from "@/lib/cadastros/mascaras";
import { UFS } from "@/lib/cadastros/ufs";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Panel } from "@/components/ui/Panel";
import { useToast } from "@/components/ui/ToastProvider";

/** Rascunho de edicao: UF comeca como string livre (inclusive vazia) ate a validacao via zod no submit. */
type EmpresaRascunho = Omit<EmpresaFormInput, "endereco"> & {
  endereco: Omit<EmpresaFormInput["endereco"], "uf"> & { uf: string };
};

function valoresIniciais(empresa?: Empresa | null): EmpresaRascunho {
  if (empresa) {
    return {
      cnpj: formatarCnpj(empresa.cnpj),
      razaoSocial: empresa.razaoSocial,
      nomeFantasia: empresa.nomeFantasia,
      inscricaoMunicipal: empresa.inscricaoMunicipal ?? "",
      email: empresa.email,
      telefone: formatarTelefone(empresa.telefone),
      endereco: { ...empresa.endereco },
      situacao: empresa.situacao,
    };
  }
  return {
    cnpj: "",
    razaoSocial: "",
    nomeFantasia: "",
    inscricaoMunicipal: "",
    email: "",
    telefone: "",
    endereco: { cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", uf: "" },
    situacao: "ativo",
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

interface EmpresaFormProps {
  empresaInicial?: Empresa | null;
  onSalvo: (empresa: Empresa) => void;
  onCancelar: () => void;
}

export function EmpresaForm({ empresaInicial, onSalvo, onCancelar }: EmpresaFormProps) {
  const [valores, setValores] = useState<EmpresaRascunho>(() => valoresIniciais(empresaInicial));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const { notificarSucesso, notificarErro } = useToast();

  function atualizarCampo<K extends keyof EmpresaRascunho>(campo: K, valor: EmpresaRascunho[K]) {
    setValores((atual) => ({ ...atual, [campo]: valor }));
  }

  function atualizarEndereco<K extends keyof EmpresaRascunho["endereco"]>(
    campo: K,
    valor: EmpresaRascunho["endereco"][K],
  ) {
    setValores((atual) => ({ ...atual, endereco: { ...atual.endereco, [campo]: valor } }));
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const resultado = empresaSchema.safeParse(valores);
    if (!resultado.success) {
      setErros(extrairErros(resultado.error.issues));
      notificarErro("Revise os campos destacados antes de salvar.");
      return;
    }
    setErros({});
    setEnviando(true);
    try {
      const normalizado: EmpresaFormValues = normalizarEmpresa(resultado.data);
      const empresa = empresaInicial
        ? atualizarEmpresa(empresaInicial.id, normalizado)
        : criarEmpresa(normalizado);
      notificarSucesso(empresaInicial ? "Empresa atualizada com sucesso." : "Empresa cadastrada com sucesso.");
      onSalvo(empresa);
    } catch (erro) {
      notificarErro(erro instanceof Error ? erro.message : "Não foi possível salvar a empresa.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Panel titulo="Dados principais">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="CNPJ" obrigatorio erro={erros["cnpj"]}>
            <Input
              value={valores.cnpj}
              onChange={(e) => atualizarCampo("cnpj", formatarCnpj(e.target.value))}
              invalido={!!erros["cnpj"]}
              placeholder="00.000.000/0000-00"
              inputMode="numeric"
            />
          </FormField>
          <FormField label="Razão social" obrigatorio erro={erros["razaoSocial"]}>
            <Input
              value={valores.razaoSocial}
              onChange={(e) => atualizarCampo("razaoSocial", e.target.value)}
              invalido={!!erros["razaoSocial"]}
            />
          </FormField>
          <FormField label="Nome fantasia" obrigatorio erro={erros["nomeFantasia"]}>
            <Input
              value={valores.nomeFantasia}
              onChange={(e) => atualizarCampo("nomeFantasia", e.target.value)}
              invalido={!!erros["nomeFantasia"]}
            />
          </FormField>
          <FormField label="Inscrição municipal" hint="Opcional">
            <Input
              value={valores.inscricaoMunicipal}
              onChange={(e) => atualizarCampo("inscricaoMunicipal", e.target.value)}
            />
          </FormField>
          <FormField label="E-mail" obrigatorio erro={erros["email"]}>
            <Input
              type="email"
              value={valores.email}
              onChange={(e) => atualizarCampo("email", e.target.value)}
              invalido={!!erros["email"]}
            />
          </FormField>
          <FormField label="Telefone" obrigatorio erro={erros["telefone"]}>
            <Input
              value={valores.telefone}
              onChange={(e) => atualizarCampo("telefone", formatarTelefone(e.target.value))}
              invalido={!!erros["telefone"]}
              placeholder="(00) 00000-0000"
              inputMode="numeric"
            />
          </FormField>
        </div>
      </Panel>

      <Panel titulo="Endereço">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField label="CEP" obrigatorio erro={erros["endereco.cep"]}>
            <Input
              value={valores.endereco.cep}
              onChange={(e) => atualizarEndereco("cep", formatarCep(e.target.value))}
              invalido={!!erros["endereco.cep"]}
              placeholder="00000-000"
              inputMode="numeric"
            />
          </FormField>
          <FormField label="Logradouro" obrigatorio erro={erros["endereco.logradouro"]} className="sm:col-span-2">
            <Input
              value={valores.endereco.logradouro}
              onChange={(e) => atualizarEndereco("logradouro", e.target.value)}
              invalido={!!erros["endereco.logradouro"]}
            />
          </FormField>
          <FormField label="Número" obrigatorio erro={erros["endereco.numero"]}>
            <Input
              value={valores.endereco.numero}
              onChange={(e) => atualizarEndereco("numero", e.target.value)}
              invalido={!!erros["endereco.numero"]}
            />
          </FormField>
          <FormField label="Complemento" hint="Opcional">
            <Input
              value={valores.endereco.complemento}
              onChange={(e) => atualizarEndereco("complemento", e.target.value)}
            />
          </FormField>
          <FormField label="Bairro" obrigatorio erro={erros["endereco.bairro"]}>
            <Input
              value={valores.endereco.bairro}
              onChange={(e) => atualizarEndereco("bairro", e.target.value)}
              invalido={!!erros["endereco.bairro"]}
            />
          </FormField>
          <FormField label="Município" obrigatorio erro={erros["endereco.municipio"]}>
            <Input
              value={valores.endereco.municipio}
              onChange={(e) => atualizarEndereco("municipio", e.target.value)}
              invalido={!!erros["endereco.municipio"]}
            />
          </FormField>
          <FormField label="UF" obrigatorio erro={erros["endereco.uf"]}>
            <Select
              value={valores.endereco.uf}
              onChange={(e) => atualizarEndereco("uf", e.target.value)}
              invalido={!!erros["endereco.uf"]}
            >
              <option value="">Selecione</option>
              {UFS.map((uf) => (
                <option key={uf.sigla} value={uf.sigla}>
                  {uf.sigla} — {uf.nome}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
      </Panel>

      <Panel titulo="Controle">
        <div className="max-w-xs">
          <FormField label="Situação" obrigatorio>
            <Select value={valores.situacao} onChange={(e) => atualizarCampo("situacao", e.target.value as EmpresaFormInput["situacao"])}>
              <option value="ativo">Ativa</option>
              <option value="inativo">Inativa</option>
            </Select>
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
          {empresaInicial ? "Salvar alterações" : "Cadastrar empresa"}
        </button>
      </div>
    </form>
  );
}
