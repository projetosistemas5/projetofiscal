import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  label: string;
  valor: string;
  icon: LucideIcon;
  tom?: "neutro" | "brand" | "red" | "amber";
}

const TONS: Record<NonNullable<StatCardProps["tom"]>, { bg: string; icon: string }> = {
  neutro: { bg: "bg-neutral-100", icon: "text-neutral-600" },
  brand: { bg: "bg-brand-50", icon: "text-brand-600" },
  red: { bg: "bg-red-50", icon: "text-red-600" },
  amber: { bg: "bg-amber-50", icon: "text-amber-600" },
};

export function StatCard({ label, valor, icon: Icon, tom = "neutro" }: StatCardProps) {
  const estilo = TONS[tom];
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-neutral-500">{label}</p>
        <div className={`flex size-8 items-center justify-center rounded-lg ${estilo.bg}`}>
          <Icon className={`size-4 ${estilo.icon}`} strokeWidth={1.75} />
        </div>
      </div>
      <p className="mt-3 text-2xl font-semibold text-neutral-900">{valor}</p>
    </div>
  );
}
