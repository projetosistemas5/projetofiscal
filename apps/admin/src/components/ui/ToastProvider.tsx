"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, XCircle, X } from "lucide-react";

interface Toast {
  id: number;
  tipo: "sucesso" | "erro";
  mensagem: string;
}

interface ToastContextValue {
  notificarSucesso: (mensagem: string) => void;
  notificarErro: (mensagem: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DURACAO_MS = 4000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const remover = useCallback((id: number) => {
    setToasts((atual) => atual.filter((t) => t.id !== id));
  }, []);

  const adicionar = useCallback(
    (tipo: Toast["tipo"], mensagem: string) => {
      const id = Date.now() + Math.random();
      setToasts((atual) => [...atual, { id, tipo, mensagem }]);
      setTimeout(() => remover(id), DURACAO_MS);
    },
    [remover],
  );

  const valor: ToastContextValue = {
    notificarSucesso: (mensagem) => adicionar("sucesso", mensagem),
    notificarErro: (mensagem) => adicionar("erro", mensagem),
  };

  return (
    <ToastContext.Provider value={valor}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border bg-white p-3.5 shadow-lg ${
              toast.tipo === "sucesso" ? "border-brand-200" : "border-red-200"
            }`}
          >
            {toast.tipo === "sucesso" ? (
              <CheckCircle2 className="mt-0.5 size-4.5 shrink-0 text-brand-600" strokeWidth={1.75} />
            ) : (
              <XCircle className="mt-0.5 size-4.5 shrink-0 text-red-600" strokeWidth={1.75} />
            )}
            <p className="flex-1 text-sm text-neutral-800">{toast.mensagem}</p>
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => remover(toast.id)}
              className="text-neutral-400 hover:text-neutral-700"
            >
              <X className="size-4" strokeWidth={1.75} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const contexto = useContext(ToastContext);
  if (!contexto) throw new Error("useToast precisa ser usado dentro de <ToastProvider>.");
  return contexto;
}
