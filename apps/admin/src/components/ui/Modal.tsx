"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";

interface ModalProps {
  aberto: boolean;
  titulo: string;
  onFechar: () => void;
  children: ReactNode;
  largura?: "sm" | "md";
}

/** Modal generico (backdrop + card centralizado) - usado pelas secoes de configuracao fiscal (Etapa 3) para formularios e visualizacoes. */
export function Modal({ aberto, titulo, onFechar, children, largura = "md" }: ModalProps) {
  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-graphite-950/50" />
      <div
        className={`relative max-h-[90vh] w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white p-5 shadow-xl ${
          largura === "sm" ? "max-w-sm" : "max-w-lg"
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-900">{titulo}</h2>
          <button type="button" aria-label="Fechar" onClick={onFechar} className="text-neutral-400 hover:text-neutral-700">
            <X className="size-4" strokeWidth={1.75} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
