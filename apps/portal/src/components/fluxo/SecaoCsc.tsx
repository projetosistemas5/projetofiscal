"use client";

/** Tela 5 (CSC). Nunca exibe o valor secreto do CSC - nem no cadastro (campo de senha) nem na lista (só id/identificador/status/data). */
import { useState, type FormEvent } from "react";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { cadastrarCsc, revogarCsc, ErroApiPortal } from "../../lib/apiClient";
import type { CscAtivoPortal } from "../../lib/types";

interface SecaoCscProps {
  cscAtivos: CscAtivoPortal[];
  onAtualizado: () => Promise<unknown>;
  onIndisponivel: (erro: unknown) => boolean;
}

export function SecaoCsc({ cscAtivos, onAtualizado, onIndisponivel }: SecaoCscProps) {
  const [identificadorCsc, setIdentificadorCsc] = useState("");
  const [csc, setCsc] = useState("");
  const [cadastrando, setCadastrando] = useState(false);
  const [erroCadastro, setErroCadastro] = useState<string | null>(null);

  const [revogandoId, setRevogandoId] = useState<string | null>(null);
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [erroRevogacao, setErroRevogacao] = useState<string | null>(null);

  function limparFormulario() {
    setIdentificadorCsc("");
    setCsc("");
  }

  async function cadastrar(evento: FormEvent) {
    evento.preventDefault();
    setErroCadastro(null);
    setCadastrando(true);
    try {
      await cadastrarCsc({ identificadorCsc, csc });
      await onAtualizado();
    } catch (e) {
      if (onIndisponivel(e)) return;
      setErroCadastro(e instanceof ErroApiPortal ? e.message : "Não foi possível cadastrar o CSC. Tente novamente.");
    } finally {
      limparFormulario();
      setCadastrando(false);
    }
  }

  async function revogar(id: string) {
    setErroRevogacao(null);
    setRevogandoId(id);
    try {
      await revogarCsc(id);
      await onAtualizado();
    } catch (e) {
      if (onIndisponivel(e)) return;
      setErroRevogacao(e instanceof ErroApiPortal ? e.message : "Não foi possível revogar este CSC. Tente novamente.");
    } finally {
      setRevogandoId(null);
      setConfirmandoId(null);
    }
  }

  return (
    <Card titulo="CSC" descricao="Código de Segurança do Contribuinte, usado para gerar o QR Code das notas.">
      {cscAtivos.length > 0 && (
        <ul className="mb-4 space-y-2">
          {cscAtivos.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-neutral-900">ID CSC: {item.identificadorCsc}</p>
                {item.dataAtivacao && (
                  <p className="text-xs text-neutral-500">Ativo desde {new Date(item.dataAtivacao).toLocaleDateString("pt-BR")}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge tom="sucesso">Ativo</Badge>
                {confirmandoId === item.id ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-neutral-500">Confirmar?</span>
                    <Button
                      type="button"
                      variante="perigo"
                      carregando={revogandoId === item.id}
                      onClick={() => revogar(item.id)}
                      className="px-2 py-1 text-xs"
                    >
                      Sim
                    </Button>
                    <Button type="button" variante="secundario" onClick={() => setConfirmandoId(null)} className="px-2 py-1 text-xs">
                      Não
                    </Button>
                  </div>
                ) : (
                  <Button type="button" variante="secundario" onClick={() => setConfirmandoId(item.id)} className="px-2 py-1 text-xs">
                    Revogar
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {erroRevogacao && (
        <div className="mb-4">
          <Alert tipo="erro">{erroRevogacao}</Alert>
        </div>
      )}

      <form onSubmit={cadastrar} className="space-y-3 border-t border-neutral-100 pt-4">
        <p className="text-xs font-medium text-neutral-600">Cadastrar novo CSC</p>
        <div>
          <label htmlFor="id-csc" className="mb-1.5 block text-xs font-medium text-neutral-600">
            ID CSC
          </label>
          <Input id="id-csc" value={identificadorCsc} onChange={(e) => setIdentificadorCsc(e.target.value)} disabled={cadastrando} />
        </div>
        <div>
          <label htmlFor="csc" className="mb-1.5 block text-xs font-medium text-neutral-600">
            CSC
          </label>
          <Input id="csc" type="password" autoComplete="off" value={csc} onChange={(e) => setCsc(e.target.value)} disabled={cadastrando} />
        </div>
        {erroCadastro && <Alert tipo="erro">{erroCadastro}</Alert>}
        <Button type="submit" carregando={cadastrando} disabled={!identificadorCsc || !csc}>
          Cadastrar CSC
        </Button>
      </form>
    </Card>
  );
}
