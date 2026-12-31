"use client";

import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import type { PontoSerieEmissoes } from "@/lib/types";

export function EmissoesChart({ dados }: { dados: PontoSerieEmissoes[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={dados} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="corAutorizados" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#059669" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#059669" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
          <XAxis dataKey="data" tick={{ fontSize: 12, fill: "#737373" }} axisLine={{ stroke: "#e5e5e5" }} tickLine={false} />
          <YAxis tick={{ fontSize: 12, fill: "#737373" }} axisLine={false} tickLine={false} width={32} />
          <Tooltip
            contentStyle={{ borderRadius: 10, borderColor: "#e5e5e5", fontSize: 13 }}
            labelStyle={{ fontWeight: 600, color: "#171717" }}
          />
          <Area
            type="monotone"
            dataKey="autorizados"
            name="Autorizados"
            stroke="#059669"
            strokeWidth={2}
            fill="url(#corAutorizados)"
          />
          <Area type="monotone" dataKey="rejeitados" name="Rejeitados" stroke="#dc2626" strokeWidth={1.5} fill="none" />
          <Area type="monotone" dataKey="erros" name="Erros de comunicação" stroke="#d97706" strokeWidth={1.5} fill="none" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
