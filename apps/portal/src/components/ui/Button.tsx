import { forwardRef, type ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: "primario" | "secundario" | "perigo";
  carregando?: boolean;
}

const ESTILOS: Record<NonNullable<ButtonProps["variante"]>, string> = {
  primario: "bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-300",
  secundario: "border border-neutral-200 text-neutral-700 hover:bg-neutral-50 disabled:text-neutral-300",
  perigo: "border border-red-200 text-red-600 hover:bg-red-50 disabled:text-red-200",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variante = "primario", carregando = false, disabled, className = "", children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || carregando}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed ${ESTILOS[variante]} ${className}`}
      {...props}
    >
      {carregando && (
        <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
      )}
      {children}
    </button>
  );
});
