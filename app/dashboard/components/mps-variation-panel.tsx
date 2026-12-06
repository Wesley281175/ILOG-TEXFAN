"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type MpsVariationRow = {
  plan_date: string;
  causa: string;
  ofs_alteradas: number;
};

type Props = {
  rows: MpsVariationRow[];
  loadError: boolean;
};

const CAUSES = [
  { key: "falha_mrp", label: "Falha de MRP", color: "#0f766e" },
  { key: "atraso_material", label: "Atraso de material", color: "#0369a1" },
  { key: "prioridade", label: "Prioridade", color: "#7c3aed" },
  { key: "outros", label: "Outros", color: "#b45309" },
] as const;

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

function dayLabel(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function chartRows(rows: MpsVariationRow[]) {
  const byDate = new Map<string, Record<string, string | number>>();
  for (const row of rows) {
    if (!CAUSES.some((cause) => cause.key === row.causa)) continue;
    const point = byDate.get(row.plan_date) ?? { plan_date: row.plan_date };
    point[row.causa] = row.ofs_alteradas;
    byDate.set(row.plan_date, point);
  }
  return [...byDate.values()].sort((left, right) => String(left.plan_date).localeCompare(String(right.plan_date)));
}

export default function MpsVariationPanel({ rows, loadError }: Props) {
  const data = chartRows(rows);

  return (
    <section className="rounded-2xl border border-violet-200 bg-violet-50 p-5 shadow-sm" aria-labelledby="mps-variation-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-teal-800">MPS · gráfico prioritário</p>
          <h2 id="mps-variation-heading" className="mt-1 text-xl font-bold text-slate-950">Variações do planejamento</h2>
          <p className="mt-1 text-sm text-slate-600">Ordens de fabricação alteradas por dia nos últimos 180 dias, agrupadas por causa raiz e consultadas na view autorizada.</p>
        </div>
        <span className="rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">Somente leitura</span>
      </div>

      {loadError ? (
        <p role="status" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          Não foi possível consultar as variações autorizadas do planejamento. Nenhum valor foi estimado.
        </p>
      ) : data.length === 0 ? (
        <div className="mt-4 grid min-h-56 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-600">
          Sem registros de alteração do planejamento no período consultado.
        </div>
      ) : (
        <div className="mt-4 h-80 w-full" role="img" aria-label="Ordens de fabricação alteradas por dia, divididas por causa raiz">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="plan_date" tickFormatter={dayLabel} tick={{ fontSize: 12 }} minTickGap={24} />
              <YAxis allowDecimals={false} tickFormatter={(value) => number.format(Number(value))} tick={{ fontSize: 12 }} />
              <Tooltip
                labelFormatter={(label) => dayLabel(String(label))}
                formatter={(value, name) => [number.format(Number(value)), String(name)]}
              />
              <Legend />
              {CAUSES.map((cause) => (
                <Bar key={cause.key} dataKey={cause.key} name={cause.label} stackId="causas" fill={cause.color} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
