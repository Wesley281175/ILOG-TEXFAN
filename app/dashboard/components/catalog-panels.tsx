"use client";

export type CatalogPanelData = { id: string; title: string; description: string; scope: string; columns: string[]; rows: Record<string, unknown>[]; loadError?: boolean };

const panelColors = ["bg-sky-50 border-sky-200", "bg-emerald-50 border-emerald-200", "bg-violet-50 border-violet-200", "bg-rose-50 border-rose-200", "bg-amber-50 border-amber-200", "bg-cyan-50 border-cyan-200"];

function fmt(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function CatalogPanels({ panels }: { panels: CatalogPanelData[] }) {
  if (!panels.length) return null;
  return <section className="space-y-4" aria-labelledby="catalog-heading">
    <header className="rounded-2xl border border-sky-200 bg-sky-50 p-5"><p className="text-xs font-bold uppercase tracking-wide text-sky-800">Catálogo 3.1</p><h2 id="catalog-heading" className="mt-1 text-xl font-bold">Visões operacionais por escopo</h2><p className="mt-1 text-sm text-slate-700">Cada bloco lê a view/RPC autorizada no servidor. Nenhuma linha de conveniência ou dado estimado é criado na interface.</p></header>
    <div className="grid gap-4 xl:grid-cols-2">{panels.map((panel, index) => <article key={panel.id} className={`overflow-hidden rounded-2xl border shadow-sm ${panelColors[index % panelColors.length]}`}>
      <div className="border-b border-slate-200/80 bg-white/45 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-bold">{panel.id} · {panel.title}</h3><p className="mt-1 text-sm text-slate-700">{panel.description}</p></div><span className="rounded-full bg-white/75 px-2.5 py-1 text-xs font-semibold">{panel.scope}</span></div></div>
      {panel.loadError ? <p role="status" className="p-5 text-sm text-amber-900">Não foi possível consultar esta view autorizada. Nenhum dado foi estimado.</p> : panel.rows.length === 0 ? <p className="p-5 text-sm text-slate-600">Sem dados para o período. Estado vazio explícito.</p> : <div className="max-h-80 overflow-auto"><table className="min-w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50"><tr>{panel.columns.map((column) => <th key={column} className="px-4 py-2 font-semibold">{column}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{panel.rows.slice(0, 100).map((row, index) => <tr key={`${panel.id}-${index}`}>{panel.columns.map((column) => <td key={column} className="max-w-56 px-4 py-2 align-top text-slate-700">{fmt(row[column])}</td>)}</tr>)}</tbody></table></div>}
    </article>)}</div>
  </section>;
}
