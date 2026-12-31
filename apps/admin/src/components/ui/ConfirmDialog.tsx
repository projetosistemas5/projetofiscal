"use client";

import { AlertTriangle } from "lucide-react";

interface ConfirmDialogProps {
  aberto: boolean;
  titulo: string;
  descricao: string;
  rotuloConfirmar?: string;
  tom?: "padrao" | "perigo";
  onConfirmar: () => void;
  onCancelar: () => void;
}

export function ConfirmDialog({
  aberto,
  titulo,
  descricao,
  rotuloConfirmar = "Confirmar",
  tom = "padrao",
  onConfirmar,
  onCancelar,
}: ConfirmDialogProps) {
  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Cancelar" onClick={onCancelar} className="absolute inset-0 bg-graphite-950/50" />
      <div className="relative w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <div
            className={`flex size-9 shrink-0 items-center justify-center rounded-full ${
              tom === "perigo" ? "bg-red-50" : "bg-amber-50"
            }`}
          >
            <AlertTriangle className={`size-4.5 ${tom === "perigo" ? "text-red-600" : "text-amber-600"}`} strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-neutral-900">{titulo}</h2>
            <p className="mt-1 text-sm text-neutral-600">{descricao}</p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancelar}
            className="rounded-lg border border-neutral-200 px-3.5 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium text-white ${
              tom === "perigo" ? "bg-red-600 hover:bg-red-700" : "bg-brand-600 hover:bg-brand-700"
            }`}
          >
            {rotuloConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
