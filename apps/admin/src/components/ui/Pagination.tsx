import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  pagina: number;
  totalPaginas: number;
  totalResultados: number;
  onMudarPagina: (pagina: number) => void;
}

export function Pagination({ pagina, totalPaginas, totalResultados, onMudarPagina }: PaginationProps) {
  if (totalResultados === 0) return null;

  return (
    <div className="flex items-center justify-between border-t border-neutral-100 px-1 pt-3">
      <p className="text-xs text-neutral-500">
        {totalResultados} {totalResultados === 1 ? "resultado" : "resultados"} · página {pagina} de {totalPaginas}
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={pagina <= 1}
          onClick={() => onMudarPagina(pagina - 1)}
          aria-label="Página anterior"
          className="flex size-7 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <ChevronLeft className="size-4" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          disabled={pagina >= totalPaginas}
          onClick={() => onMudarPagina(pagina + 1)}
          aria-label="Próxima página"
          className="flex size-7 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <ChevronRight className="size-4" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
