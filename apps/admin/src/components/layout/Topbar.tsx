"use client";

import { usePathname } from "next/navigation";
import { Menu, Search, Bell } from "lucide-react";
import { tituloDaPagina } from "@/lib/navegacao";

export function Topbar({ onAbrirMenu }: { onAbrirMenu: () => void }) {
  const pathname = usePathname();
  const titulo = tituloDaPagina(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-neutral-200 bg-white/90 px-4 backdrop-blur sm:px-6">
      <button
        type="button"
        aria-label="Abrir menu"
        onClick={onAbrirMenu}
        className="-ml-1 flex size-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 lg:hidden"
      >
        <Menu className="size-5" strokeWidth={1.75} />
      </button>

      <h1 className="text-base font-semibold text-neutral-900">{titulo}</h1>

      <span className="ml-1 inline-flex items-center rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-inset ring-brand-200">
        Homologação
      </span>

      <div className="ml-auto flex items-center gap-2">
        <div className="relative hidden sm:block">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" strokeWidth={1.75} />
          <input
            type="search"
            placeholder="Buscar documento, empresa..."
            disabled
            className="w-64 rounded-lg border border-neutral-200 bg-neutral-50 py-2 pr-3 pl-9 text-sm text-neutral-500 placeholder:text-neutral-400 focus:outline-none disabled:cursor-not-allowed"
          />
        </div>

        <button
          type="button"
          aria-label="Notificações"
          className="flex size-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
        >
          <Bell className="size-5" strokeWidth={1.75} />
        </button>

        <div className="ml-1 flex items-center gap-2.5 border-l border-neutral-200 pl-3">
          <div className="flex size-8 items-center justify-center rounded-full bg-graphite-800 text-xs font-semibold text-white">
            MF
          </div>
          <div className="hidden leading-tight sm:block">
            <p className="text-sm font-medium text-neutral-900">Usuário demo</p>
            <p className="text-xs text-neutral-500">admin</p>
          </div>
        </div>
      </div>
    </header>
  );
}
