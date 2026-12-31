"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { XML_ASSINADO_FIXTURE, XML_GERADO_FIXTURE } from "@/lib/documentosFiscais/xmlFixtures";

type AbaXml = "gerado" | "assinado" | "entrada" | "retorno";

interface XmlViewerPanelProps {
  temXmlGerado: boolean;
  temXmlAssinado: boolean;
}

const ABAS: { chave: AbaXml; label: string }[] = [
  { chave: "entrada", label: "XML de entrada" },
  { chave: "gerado", label: "XML gerado" },
  { chave: "assinado", label: "XML assinado" },
  { chave: "retorno", label: "XML de retorno" },
];

export function XmlViewerPanel({ temXmlGerado, temXmlAssinado }: XmlViewerPanelProps) {
  const abaInicial: AbaXml = temXmlGerado ? "gerado" : "entrada";
  const [aba, setAba] = useState<AbaXml>(abaInicial);
  const [copiado, setCopiado] = useState(false);

  const conteudo = obterConteudo(aba, temXmlGerado, temXmlAssinado);

  async function copiar() {
    if (!conteudo.disponivel) return;
    await navigator.clipboard.writeText(conteudo.texto);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {ABAS.map((item) => (
          <button
            key={item.chave}
            type="button"
            onClick={() => setAba(item.chave)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              aba === item.chave ? "bg-brand-600 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {conteudo.disponivel ? (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50">
          <div className="flex items-center justify-between border-b border-neutral-200 px-3 py-2">
            <p className="text-xs text-neutral-500">
              Conteúdo de demonstração — mesmo fixture reaproveitado para todos os documentos fictícios. Somente leitura.
            </p>
            <button
              type="button"
              onClick={copiar}
              className="flex shrink-0 items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
            >
              {copiado ? <Check className="size-3.5 text-brand-600" strokeWidth={2} /> : <Copy className="size-3.5" strokeWidth={1.75} />}
              {copiado ? "Copiado" : "Copiar"}
            </button>
          </div>
          <pre className="max-h-80 overflow-auto p-3 font-mono text-[11px] leading-relaxed break-all whitespace-pre-wrap text-neutral-700">
            {conteudo.texto}
          </pre>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-4 text-sm text-neutral-500">
          {conteudo.texto}
        </div>
      )}
    </div>
  );
}

function obterConteudo(aba: AbaXml, temXmlGerado: boolean, temXmlAssinado: boolean): { disponivel: boolean; texto: string } {
  if (aba === "entrada") {
    return {
      disponivel: false,
      texto:
        "Não aplicável nesta versão do motor fiscal: a solicitação de emissão recebe um payload em JSON, não um XML de entrada.",
    };
  }
  if (aba === "retorno") {
    return {
      disponivel: false,
      texto:
        "Não implementado no simulador atual: o ambiente simulado retorna um resultado estruturado (protocolo, código, motivo), não um XML de retorno bruto.",
    };
  }
  if (aba === "gerado") {
    if (!temXmlGerado) {
      return { disponivel: false, texto: "Este documento não chegou a ter XML gerado (rejeitado antes da montagem)." };
    }
    return { disponivel: true, texto: XML_GERADO_FIXTURE };
  }
  if (!temXmlAssinado) {
    return { disponivel: false, texto: "Este documento não chegou a ter XML assinado." };
  }
  return { disponivel: true, texto: XML_ASSINADO_FIXTURE };
}
