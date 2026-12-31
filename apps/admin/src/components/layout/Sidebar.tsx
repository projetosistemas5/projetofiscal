"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileSpreadsheet, X } from "lucide-react";
import { NAVEGACAO } from "@/lib/navegacao";

interface SidebarProps {
  /** Controla a visibilidade em telas < lg (tablet/mobile), como drawer sobreposto. */
  aberta: boolean;
  onFechar: () => void;
}

function ConteudoSidebar({ pathname, onNavegar }: { pathname: string; onNavegar?: () => void }) {
  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2 px-5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-brand-500/15">
          <FileSpreadsheet className="size-4.5 text-brand-400" strokeWidth={2} />
        </div>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-white">Motor Fiscal</p>
          <p className="text-[11px] text-graphite-300">Painel administrativo</p>
        </div>
      </div>

      <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 pb-6">
        {NAVEGACAO.map((secao) => (
          <div key={secao.titulo} className="mt-5 first:mt-2">
            <p className="px-3 text-[11px] font-semibold tracking-wider text-graphite-400 uppercase">
              {secao.titulo}
            </p>
            <ul className="mt-1.5 space-y-0.5">
              {secao.itens.map((item) => {
                const ativo = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavegar}
                      className={`group flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
                        ativo
                          ? "bg-brand-500/15 font-medium text-white"
                          : "text-graphite-300 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <Icon
                        className={`size-4 shrink-0 ${ativo ? "text-brand-400" : "text-graphite-400 group-hover:text-graphite-200"}`}
                        strokeWidth={1.75}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/5 px-5 py-4">
        <p className="text-[11px] text-graphite-400">Ambiente de homologação</p>
        <p className="mt-0.5 text-[11px] text-graphite-500">v0.1 · dados de demonstração</p>
      </div>
    </>
  );
}

export function Sidebar({ aberta, onFechar }: SidebarProps) {
  const pathname = usePathname();

  return (
    <>
      {/* Desktop: fixa, sempre visivel (lg+) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-graphite-900 lg:flex">
        <ConteudoSidebar pathname={pathname} />
      </aside>

      {/* Tablet/mobile: drawer sobreposto, controlado por AppShell */}
      {aberta ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={onFechar}
            className="absolute inset-0 bg-graphite-950/60 backdrop-blur-[1px]"
          />
          <aside className="relative flex h-full w-72 max-w-[80vw] flex-col bg-graphite-900 shadow-xl">
            <button
              type="button"
              aria-label="Fechar menu"
              onClick={onFechar}
              className="absolute top-4 right-3 flex size-8 items-center justify-center rounded-lg text-graphite-300 hover:bg-white/5 hover:text-white"
            >
              <X className="size-4.5" strokeWidth={1.75} />
            </button>
            <ConteudoSidebar pathname={pathname} onNavegar={onFechar} />
          </aside>
        </div>
      ) : null}
    </>
  );
}
