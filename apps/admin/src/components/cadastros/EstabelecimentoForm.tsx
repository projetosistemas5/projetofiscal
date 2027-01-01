"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import type { Estabelecimento, EstabelecimentoFormValues } from "@/lib/cadastros/types";
import {
  estabelecimentoSchema,
  normalizarEstabelecimento,
  type EstabelecimentoFormInput,
} from "@/lib/cadastros/schemas";
import { criarEstabelecimento, atualizarEstabelecimento, CnpjJaCadastradoError } from "@/lib/cadastros/estabelecimentosService";
import { formatarCnpj } from "@/lib/cadastros/validacaoCnpj";
import { formatarCep } from "@/lib/cadastros/mascaras";
import { UFS } from "@/lib/cadastros/ufs";
import type { GrupoEmpresarial } from "@/lib/gruposEmpresariais/types";
import { listarGrupos } from "@/lib/gruposEmpresariais/gruposEmpresariaisService";
import { verificarTrocaDeGrupo, sincronizarAposSalvar } from "@/lib/gruposEmpresariais/vinculoEstabelecimentoGrupo";
import { CriarGrupoModal } from "@/components/gruposEmpresariais/CriarGrupoModal";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Panel } from "@/components/ui/Panel";
import { useToast } from "@/components/ui/ToastProvider";

/** Rascunho de edicao: UF (do endereco e de emissao) comeca como string livre ate a validacao via zod no submit. */
type EstabelecimentoRascunho = Omit<EstabelecimentoFormInput, "endereco" | "ufEmissao"> & {
  endereco: Omit<EstabelecimentoFormInput["endereco"], "uf"> & { uf: string };
  ufEmissao: string;
};

function valoresIniciais(estabelecimento?: Estabelecimento | null): EstabelecimentoRascunho {
  if (estabelecimento) {
    return {
      cnpj: formatarCnpj(estabelecimento.cnpj),
      razaoSocial: estabelecimento.razaoSocial,
      nomeFantasia: estabelecimento.nomeFantasia,
      inscricaoEstadual: estabelecimento.inscricaoEstadual,
      inscricaoMunicipal: estabelecimento.inscricaoMunicipal ?? "",
      endereco: { ...estabelecimento.endereco },
      modeloFiscal: "65",
      ambiente: estabelecimento.ambiente,
      regimeTributario: estabelecimento.regimeTributario,
      ufEmissao: estabelecimento.ufEmissao,
      situacao: estabelecimento.situacao,
      grupoEmpresarialId: estabelecimento.grupoEmpresarialId ?? "",
    };
  }
  return {
    cnpj: "",
    razaoSocial: "",
    nomeFantasia: "",
    inscricaoEstadual: "",
    inscricaoMunicipal: "",
    endereco: { cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", uf: "" },
    modeloFiscal: "65",
    ambiente: "homologacao",
    regimeTributario: "simples_nacional",
    ufEmissao: "",
    situacao: "ativo",
    grupoEmpresarialId: "",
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

interface EstabelecimentoFormProps {
  estabelecimentoInicial?: Estabelecimento | null;
  onSalvo: (estabelecimento: Estabelecimento) => void;
  onCancelar: () => void;
}

export function EstabelecimentoForm({ estabelecimentoInicial, onSalvo, onCancelar }: EstabelecimentoFormProps) {
  const [valores, setValores] = useState<EstabelecimentoRascunho>(() => valoresIniciais(estabelecimentoInicial));
  const [ufEmissaoTocada, setUfEmissaoTocada] = useState(!!estabelecimentoInicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [grupos, setGrupos] = useState<GrupoEmpresarial[]>([]);
  const [modalGrupoAberto, setModalGrupoAberto] = useState(false);
  const { notificarSucesso, notificarErro } = useToast();

  useEffect(() => {
    setGrupos(listarGrupos());
  }, []);

  const gruposOrdenados = useMemo(
    () => [...grupos].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [grupos],
  );

  function atualizarCampo<K extends keyof EstabelecimentoRascunho>(campo: K, valor: EstabelecimentoRascunho[K]) {
    setValores((atual) => ({ ...atual, [campo]: valor }));
  }

  function atualizarEndereco<K extends keyof EstabelecimentoRascunho["endereco"]>(
    campo: K,
    valor: EstabelecimentoRascunho["endereco"][K],
  ) {
    setValores((atual) => {
      const novoEndereco = { ...atual.endereco, [campo]: valor };
      // UF de emissao acompanha o endereco ate o usuario escolher manualmente outra (decisao administrativa separada do dado cadastral).
      const ufEmissao = campo === "uf" && !ufEmissaoTocada ? (valor as string) : atual.ufEmissao;
      return { ...atual, endereco: novoEndereco, ufEmissao };
    });
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const resultado = estabelecimentoSchema.safeParse(valores);
    if (!resultado.success) {
      setErros(extrairErros(resultado.error.issues));
      notificarErro("Revise os campos destacados antes de salvar.");
      return;
    }

    const grupoAnteriorId = estabelecimentoInicial?.grupoEmpresarialId ?? null;
    const grupoNovoId = resultado.data.grupoEmpresarialId.trim() === "" ? null : resultado.data.grupoEmpresarialId;

    // Bloqueia ANTES de salvar: nunca deixa um grupo sem controladora "por
    // acidente" (ver vinculoEstabelecimentoGrupo.ts).
    if (estabelecimentoInicial) {
      const bloqueio = verificarTrocaDeGrupo(estabelecimentoInicial.id, grupoAnteriorId, grupoNovoId);
      if (bloqueio) {
        setErros((atual) => ({ ...atual, grupoEmpresarialId: bloqueio }));
        notificarErro(bloqueio);
        return;
      }
    }

    setErros({});
    setEnviando(true);
    try {
      const normalizado: EstabelecimentoFormValues = normalizarEstabelecimento(resultado.data);
      const estabelecimento = estabelecimentoInicial
        ? atualizarEstabelecimento(estabelecimentoInicial.id, normalizado)
        : criarEstabelecimento(normalizado);
      sincronizarAposSalvar(estabelecimento.id, grupoAnteriorId, grupoNovoId);
      notificarSucesso(
        estabelecimentoInicial ? "Estabelecimento atualizado com sucesso." : "Estabelecimento cadastrado com sucesso.",
      );
      onSalvo(estabelecimento);
    } catch (erro) {
      if (erro instanceof CnpjJaCadastradoError) {
        setErros((atual) => ({ ...atual, cnpj: erro.message }));
        notificarErro(erro.message);
      } else {
        notificarErro(erro instanceof Error ? erro.message : "Não foi possível salvar o estabelecimento.");
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Panel titulo="Identificação">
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
          <FormField label="Inscrição estadual" obrigatorio erro={erros["inscricaoEstadual"]}>
            <Input
              value={valores.inscricaoEstadual}
              onChange={(e) => atualizarCampo("inscricaoEstadual", e.target.value)}
              invalido={!!erros["inscricaoEstadual"]}
            />
          </FormField>
          <FormField label="Inscrição municipal" hint="Opcional">
            <Input
              value={valores.inscricaoMunicipal}
              onChange={(e) => atualizarCampo("inscricaoMunicipal", e.target.value)}
            />
          </FormField>
          <FormField
            label="Grupo empresarial"
            hint="Opcional - agrupa estabelecimentos do mesmo grupo econômico, sem efeito em dados fiscais"
            erro={erros["grupoEmpresarialId"]}
            className="sm:col-span-2"
          >
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <Select
                  value={valores.grupoEmpresarialId}
                  onChange={(e) => atualizarCampo("grupoEmpresarialId", e.target.value)}
                  invalido={!!erros["grupoEmpresarialId"]}
                >
                  <option value="">Nenhum grupo</option>
                  {gruposOrdenados.map((grupo) => (
                    <option key={grupo.id} value={grupo.id}>
                      {grupo.nome}
                      {grupo.situacao === "arquivado" ? " (arquivado)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <button
                type="button"
                title="Criar novo grupo empresarial"
                onClick={() => setModalGrupoAberto(true)}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50"
              >
                <Plus className="size-4" strokeWidth={1.75} />
              </button>
            </div>
          </FormField>
        </div>
      </Panel>

      <Panel titulo="Localização">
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

      <Panel titulo="Configurações fiscais iniciais">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label="Modelo fiscal" obrigatorio>
            <Select value={valores.modeloFiscal} disabled>
              <option value="65">NFC-e (modelo 65)</option>
            </Select>
          </FormField>
          <FormField label="Ambiente" obrigatorio erro={erros["ambiente"]}>
            <Select
              value={valores.ambiente}
              onChange={(e) => atualizarCampo("ambiente", e.target.value as EstabelecimentoFormInput["ambiente"])}
              invalido={!!erros["ambiente"]}
            >
              <option value="homologacao">Homologação</option>
              <option value="producao">Produção</option>
            </Select>
          </FormField>
          <FormField label="Regime tributário" obrigatorio erro={erros["regimeTributario"]}>
            <Select
              value={valores.regimeTributario}
              onChange={(e) =>
                atualizarCampo("regimeTributario", e.target.value as EstabelecimentoFormInput["regimeTributario"])
              }
              invalido={!!erros["regimeTributario"]}
            >
              <option value="simples_nacional">Simples Nacional</option>
              <option value="simples_nacional_sublimite">Simples Nacional — excesso de sublimite</option>
              <option value="regime_normal">Regime Normal</option>
            </Select>
          </FormField>
          <FormField
            label="UF de emissão"
            obrigatorio
            erro={erros["ufEmissao"]}
            hint="Sugerida a partir do endereço - pode ser ajustada"
          >
            <Select
              value={valores.ufEmissao}
              onChange={(e) => {
                setUfEmissaoTocada(true);
                atualizarCampo("ufEmissao", e.target.value);
              }}
              invalido={!!erros["ufEmissao"]}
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
            <Select
              value={valores.situacao}
              onChange={(e) => atualizarCampo("situacao", e.target.value as EstabelecimentoFormInput["situacao"])}
            >
              <option value="ativo">Ativo</option>
              <option value="inativo">Inativo</option>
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
          {estabelecimentoInicial ? "Salvar alterações" : "Cadastrar estabelecimento"}
        </button>
      </div>

      <CriarGrupoModal
        aberto={modalGrupoAberto}
        onFechar={() => setModalGrupoAberto(false)}
        onCriado={(grupo) => {
          setGrupos((atual) => [...atual, grupo]);
          atualizarCampo("grupoEmpresarialId", grupo.id);
        }}
      />
    </form>
  );
}
