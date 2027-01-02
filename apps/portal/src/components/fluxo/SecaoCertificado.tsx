"use client";

/**
 * Tela 4 (certificado digital). O arquivo PFX e a senha nunca tocam localStorage/sessionStorage -
 * ficam só em estado de componente (memória), e são limpos (`limparCampos`) tanto em sucesso
 * quanto em erro, logo após o envio.
 */
import { useRef, useState, type FormEvent } from "react";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { enviarCertificado, ErroApiPortal } from "../../lib/apiClient";
import { arquivoParaBase64 } from "../../lib/base64";
import { LIMITE_PFX_BRUTO_BYTES } from "../../lib/limites";
import type { CertificadoResumo } from "../../lib/types";

type CertificadoAtual = Pick<CertificadoResumo, "situacao" | "validadeInicio" | "validadeFim"> | null;

function statusCertificado(certificado: CertificadoAtual): { texto: string; tom: "neutro" | "sucesso" | "alerta" | "erro" } {
  if (!certificado) return { texto: "Ausente", tom: "alerta" };
  if (certificado.situacao !== "ativo") return { texto: "Substituído", tom: "neutro" };
  if (new Date(certificado.validadeFim).getTime() < Date.now()) return { texto: "Vencido", tom: "erro" };
  return { texto: "Ativo", tom: "sucesso" };
}

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR");
}

interface SecaoCertificadoProps {
  certificado: CertificadoAtual;
  onAtualizado: () => Promise<unknown>;
  onIndisponivel: (erro: unknown) => boolean;
}

export function SecaoCertificado({ certificado, onAtualizado, onIndisponivel }: SecaoCertificadoProps) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState(false);
  const refArquivo = useRef<HTMLInputElement>(null);

  const status = statusCertificado(certificado);

  function limparCampos() {
    setArquivo(null);
    setSenha("");
    if (refArquivo.current) refArquivo.current.value = "";
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!arquivo) return;
    setErro(null);
    setSucesso(false);

    if (arquivo.size > LIMITE_PFX_BRUTO_BYTES) {
      setErro(`O arquivo excede o limite de ${Math.round(LIMITE_PFX_BRUTO_BYTES / 1024)} KB.`);
      limparCampos();
      return;
    }

    setEnviando(true);
    try {
      const pfxBase64 = await arquivoParaBase64(arquivo);
      await enviarCertificado({ pfxBase64, senha });
      await onAtualizado();
      setSucesso(true);
    } catch (e) {
      if (onIndisponivel(e)) return;
      setErro(e instanceof ErroApiPortal ? e.message : "Não foi possível enviar o certificado. Tente novamente.");
    } finally {
      limparCampos();
      setEnviando(false);
    }
  }

  return (
    <Card titulo="Certificado digital" descricao="Certificado A1 usado para assinar os documentos fiscais." acao={<Badge tom={status.tom}>{status.texto}</Badge>}>
      {certificado && certificado.situacao === "ativo" && (
        <p className="mb-4 text-xs text-neutral-500">Válido de {formatarData(certificado.validadeInicio)} até {formatarData(certificado.validadeFim)}.</p>
      )}
      <form onSubmit={enviar} className="space-y-3">
        <div>
          <label htmlFor="arquivo-pfx" className="mb-1.5 block text-xs font-medium text-neutral-600">
            {certificado ? "Substituir certificado (.pfx)" : "Arquivo do certificado (.pfx)"}
          </label>
          <input
            id="arquivo-pfx"
            ref={refArquivo}
            type="file"
            accept=".pfx,.p12"
            onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
            disabled={enviando}
            className="block w-full text-sm text-neutral-600 file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-neutral-700 hover:file:bg-neutral-200"
          />
        </div>
        <div>
          <label htmlFor="senha-pfx" className="mb-1.5 block text-xs font-medium text-neutral-600">
            Senha do certificado
          </label>
          <Input
            id="senha-pfx"
            type="password"
            autoComplete="off"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            disabled={enviando}
          />
        </div>
        {erro && <Alert tipo="erro">{erro}</Alert>}
        {sucesso && !erro && <Alert tipo="sucesso">Certificado enviado com sucesso.</Alert>}
        <Button type="submit" carregando={enviando} disabled={!arquivo || !senha}>
          {certificado ? "Substituir certificado" : "Enviar certificado"}
        </Button>
      </form>
    </Card>
  );
}
