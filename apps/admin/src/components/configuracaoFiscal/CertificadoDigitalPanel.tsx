"use client";

import { useState, type FormEvent } from "react";
import { ShieldCheck, Upload, Eye } from "lucide-react";
import type { CertificadoDigital } from "@/lib/configuracaoFiscal/types";
import { salvarCertificado } from "@/lib/configuracaoFiscal/certificadoService";
import { calcularSituacaoCertificado } from "@/lib/configuracaoFiscal/derivacoes";
import { certificadoSchema, type CertificadoFormInput } from "@/lib/configuracaoFiscal/schemas";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { Panel } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { Modal } from "@/components/ui/Modal";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";
import { apresentarSituacaoCertificado } from "./apresentacao";

function formatarData(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("pt-BR");
}

interface CertificadoDigitalPanelProps {
  estabelecimentoId: string;
  cnpjEstabelecimento: string;
  certificado: CertificadoDigital | null;
  onAtualizado: (certificado: CertificadoDigital) => void;
}

export function CertificadoDigitalPanel({
  estabelecimentoId,
  cnpjEstabelecimento,
  certificado,
  onAtualizado,
}: CertificadoDigitalPanelProps) {
  const [modalForm, setModalForm] = useState(false);
  const [modalDetalhes, setModalDetalhes] = useState(false);
  const [valores, setValores] = useState<CertificadoFormInput>({
    nome: certificado?.nome ?? "",
    dataValidade: certificado?.dataValidade ?? "",
  });
  const [erros, setErros] = useState<Record<string, string>>({});
  const { notificarSucesso, notificarErro } = useToast();

  const situacao = calcularSituacaoCertificado(certificado);
  const apresentacao = apresentarSituacaoCertificado(situacao);

  function abrirFormulario() {
    setValores({ nome: certificado?.nome ?? "", dataValidade: certificado?.dataValidade ?? "" });
    setErros({});
    setModalForm(true);
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const resultado = certificadoSchema.safeParse(valores);
    if (!resultado.success) {
      const novosErros: Record<string, string> = {};
      for (const issue of resultado.error.issues) novosErros[issue.path.join(".")] = issue.message;
      setErros(novosErros);
      return;
    }
    const salvo = salvarCertificado(estabelecimentoId, resultado.data);
    onAtualizado(salvo);
    notificarSucesso("Certificado digital atualizado (simulação de demonstração).");
    setModalForm(false);
  }

  return (
    <Panel titulo="Certificado digital">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50">
            <ShieldCheck className="size-4.5 text-brand-600" strokeWidth={1.75} />
          </div>
          <div>
            <p className="text-sm font-medium text-neutral-900">{certificado ? certificado.nome : "Nenhum certificado cadastrado"}</p>
            <p className="text-xs text-neutral-500">
              {certificado ? `Tipo A1 · válido até ${formatarData(certificado.dataValidade)}` : "Cadastre um certificado de demonstração."}
            </p>
            <div className="mt-1.5">
              <StatusPill label={apresentacao.label} tom={apresentacao.tom} />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2">
          <button
            type="button"
            onClick={abrirFormulario}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
          >
            <Upload className="size-3.5" strokeWidth={1.75} />
            {certificado ? "Substituir" : "Cadastrar"}
          </button>
          {certificado ? (
            <button
              type="button"
              onClick={() => setModalDetalhes(true)}
              className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
            >
              <Eye className="size-3.5" strokeWidth={1.75} />
              Visualizar
            </button>
          ) : null}
        </div>
      </div>

      <Modal aberto={modalForm} titulo="Cadastrar/substituir certificado" onFechar={() => setModalForm(false)} largura="sm">
        <p className="mb-4 text-xs text-neutral-500">
          Simulação de demonstração — nenhum arquivo PFX/P12 ou senha real é enviado ou armazenado nesta etapa.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Nome de identificação" obrigatorio erro={erros["nome"]}>
            <Input
              value={valores.nome}
              onChange={(e) => setValores((v) => ({ ...v, nome: e.target.value }))}
              invalido={!!erros["nome"]}
              placeholder="Ex.: Certificado A1 — Matriz"
            />
          </FormField>
          <FormField label="Data de validade" obrigatorio erro={erros["dataValidade"]}>
            <Input
              type="date"
              value={valores.dataValidade}
              onChange={(e) => setValores((v) => ({ ...v, dataValidade: e.target.value }))}
              invalido={!!erros["dataValidade"]}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalForm(false)}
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

      <Modal aberto={modalDetalhes} titulo="Informações do certificado" onFechar={() => setModalDetalhes(false)} largura="sm">
        {certificado ? (
          <div className="grid grid-cols-1 gap-3 text-sm">
            <Campo label="Nome de identificação" valor={certificado.nome} />
            <Campo label="Tipo" valor="A1" />
            <Campo label="CNPJ vinculado" valor={formatarCnpj(cnpjEstabelecimento)} />
            <Campo label="Data de validade" valor={formatarData(certificado.dataValidade)} />
            <Campo label="Data de cadastro" valor={new Date(certificado.dataCadastro).toLocaleDateString("pt-BR")} />
            <div>
              <p className="text-xs text-neutral-500">Situação</p>
              <div className="mt-1">
                <StatusPill label={apresentacao.label} tom={apresentacao.tom} />
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </Panel>
  );
}

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-neutral-900">{valor}</p>
    </div>
  );
}
