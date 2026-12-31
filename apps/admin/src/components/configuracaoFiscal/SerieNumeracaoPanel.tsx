"use client";

import { useState, type FormEvent } from "react";
import { Pencil, Hash, AlertTriangle } from "lucide-react";
import type { AmbienteFiscalConfig } from "@/lib/cadastros/types";
import { LABEL_AMBIENTE_FISCAL } from "@/lib/cadastros/types";
import type { SerieNumeracao } from "@/lib/configuracaoFiscal/types";
import { salvarSerie } from "@/lib/configuracaoFiscal/serieNumeracaoService";
import { serieSchema, type SerieFormInput } from "@/lib/configuracaoFiscal/schemas";
import { Panel } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { apresentarSituacaoSerie } from "./apresentacao";

const AMBIENTES: AmbienteFiscalConfig[] = ["homologacao", "producao"];

interface SerieNumeracaoPanelProps {
  estabelecimentoId: string;
  ambienteAtual: AmbienteFiscalConfig;
  series: SerieNumeracao[];
  onAtualizado: (serie: SerieNumeracao) => void;
}

export function SerieNumeracaoPanel({ estabelecimentoId, ambienteAtual, series, onAtualizado }: SerieNumeracaoPanelProps) {
  const [ambienteEmEdicao, setAmbienteEmEdicao] = useState<AmbienteFiscalConfig | null>(null);
  const [valores, setValores] = useState<{ serie: string; proximoNumero: string; ultimoNumeroUtilizado: string; situacao: "ativa" | "inativa" }>({
    serie: "",
    proximoNumero: "",
    ultimoNumeroUtilizado: "",
    situacao: "ativa",
  });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [dadosConfirmados, setDadosConfirmados] = useState<SerieFormInput | null>(null);
  const { notificarSucesso } = useToast();

  function porAmbiente(ambiente: AmbienteFiscalConfig): SerieNumeracao | undefined {
    return series.find((s) => s.ambiente === ambiente);
  }

  function abrirEdicao(ambiente: AmbienteFiscalConfig) {
    const atual = porAmbiente(ambiente);
    setValores({
      serie: atual?.serie ?? "",
      proximoNumero: atual ? String(atual.proximoNumero) : "",
      ultimoNumeroUtilizado: atual?.ultimoNumeroUtilizado != null ? String(atual.ultimoNumeroUtilizado) : "",
      situacao: atual?.situacao ?? "ativa",
    });
    setErros({});
    setAmbienteEmEdicao(ambiente);
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const resultado = serieSchema.safeParse({
      serie: valores.serie,
      proximoNumero: valores.proximoNumero,
      ultimoNumeroUtilizado: valores.ultimoNumeroUtilizado === "" ? null : valores.ultimoNumeroUtilizado,
      situacao: valores.situacao,
    });
    if (!resultado.success) {
      const novosErros: Record<string, string> = {};
      for (const issue of resultado.error.issues) novosErros[issue.path.join(".")] = issue.message;
      setErros(novosErros);
      return;
    }
    setErros({});
    // Exibe o alerta de confirmacao antes de efetivar a alteracao de numeracao (pedido explicito desta etapa).
    setDadosConfirmados(resultado.data);
  }

  function handleConfirmar() {
    if (!ambienteEmEdicao || !dadosConfirmados) return;
    const salvo = salvarSerie(estabelecimentoId, ambienteEmEdicao, dadosConfirmados);
    onAtualizado(salvo);
    notificarSucesso("Série/numeração salva (dado de demonstração local).");
    setDadosConfirmados(null);
    setAmbienteEmEdicao(null);
  }

  return (
    <Panel titulo="Série e numeração">
      <div className="space-y-3">
        {AMBIENTES.map((ambiente) => {
          const serieAtual = porAmbiente(ambiente);
          const apresentacao = apresentarSituacaoSerie(serieAtual?.situacao ?? null);
          return (
            <div
              key={ambiente}
              className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
                ambiente === ambienteAtual ? "border-brand-200 bg-brand-50/40" : "border-neutral-200"
              }`}
            >
              <div className="flex items-start gap-3">
                <Hash className="mt-0.5 size-4 shrink-0 text-neutral-400" strokeWidth={1.75} />
                <div>
                  <p className="text-sm font-medium text-neutral-900">
                    {LABEL_AMBIENTE_FISCAL[ambiente]}
                    {ambiente === ambienteAtual ? <span className="ml-1.5 text-xs font-normal text-brand-700">(ambiente atual)</span> : null}
                  </p>
                  {serieAtual ? (
                    <p className="text-xs text-neutral-500">
                      Série {serieAtual.serie} · próximo número {serieAtual.proximoNumero} · último utilizado{" "}
                      {serieAtual.ultimoNumeroUtilizado ?? "—"}
                    </p>
                  ) : (
                    <p className="text-xs text-neutral-500">Nenhuma série definida para este ambiente.</p>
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
                {serieAtual ? "Editar" : "Configurar"}
              </button>
            </div>
          );
        })}
      </div>

      <Modal
        aberto={ambienteEmEdicao !== null}
        titulo={`Série e numeração — ${ambienteEmEdicao ? LABEL_AMBIENTE_FISCAL[ambienteEmEdicao] : ""}`}
        onFechar={() => setAmbienteEmEdicao(null)}
        largura="sm"
      >
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <p>
            A numeração fiscal exige cuidado. Esta tela só representa um dado de demonstração local — em produção, o controle real de
            numeração e concorrência é responsabilidade exclusiva do motor fiscal (apps/fiscal-api), não desta interface.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Série" obrigatorio erro={erros["serie"]}>
            <Input value={valores.serie} onChange={(e) => setValores((v) => ({ ...v, serie: e.target.value }))} invalido={!!erros["serie"]} />
          </FormField>
          <FormField label="Próximo número" obrigatorio erro={erros["proximoNumero"]}>
            <Input
              type="number"
              min={1}
              value={valores.proximoNumero}
              onChange={(e) => setValores((v) => ({ ...v, proximoNumero: e.target.value }))}
              invalido={!!erros["proximoNumero"]}
            />
          </FormField>
          <FormField label="Último número utilizado" hint="Opcional - deixe em branco se ainda não houve emissão">
            <Input
              type="number"
              min={0}
              value={valores.ultimoNumeroUtilizado}
              onChange={(e) => setValores((v) => ({ ...v, ultimoNumeroUtilizado: e.target.value }))}
            />
          </FormField>
          <FormField label="Situação da série" obrigatorio>
            <Select
              value={valores.situacao}
              onChange={(e) => setValores((v) => ({ ...v, situacao: e.target.value as "ativa" | "inativa" }))}
            >
              <option value="ativa">Ativa</option>
              <option value="inativa">Inativa</option>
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

      <ConfirmDialog
        aberto={dadosConfirmados !== null}
        titulo="Confirmar alteração de numeração"
        descricao="Você está alterando a série/numeração fiscal de demonstração deste estabelecimento. Confirma a alteração?"
        rotuloConfirmar="Confirmar alteração"
        tom="perigo"
        onConfirmar={handleConfirmar}
        onCancelar={() => setDadosConfirmados(null)}
      />
    </Panel>
  );
}
