import type { ReactNode } from "react";

interface FormFieldProps {
  label: string;
  erro?: string;
  obrigatorio?: boolean;
  hint?: string;
  children: ReactNode;
  className?: string;
}

export function FormField({ label, erro, obrigatorio, hint, children, className = "" }: FormFieldProps) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium text-neutral-700">
        {label} {obrigatorio ? <span className="text-red-500">*</span> : null}
      </span>
      {children}
      {erro ? (
        <span className="mt-1 block text-xs text-red-600">{erro}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-neutral-500">{hint}</span>
      ) : null}
    </label>
  );
}
