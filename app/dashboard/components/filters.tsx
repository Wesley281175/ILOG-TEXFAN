import Link from "next/link";

export type FilterOptions = { drivers: { id: string; name: string; role: string }[]; cities: string[] };
export type DashboardFilters = { driverId: string; city: string; date: string };

export function Filters({ options, initial }: { options: FilterOptions; initial: DashboardFilters }) {
  return <form className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4" method="get">
    <label className="text-sm font-semibold">Data<input name="date" type="date" defaultValue={initial.date} className="mt-1 block w-full rounded-lg border p-2 font-normal" /></label>
    <label className="text-sm font-semibold">Motorista<select name="driver" defaultValue={initial.driverId} className="mt-1 block w-full rounded-lg border p-2 font-normal"><option value="">Todos</option>{options.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <label className="text-sm font-semibold">Cidade<select name="city" defaultValue={initial.city} className="mt-1 block w-full rounded-lg border p-2 font-normal"><option value="">Todas</option>{options.cities.map((city) => <option key={city}>{city}</option>)}</select></label>
    <div className="flex items-end gap-2"><button className="rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white" type="submit">Aplicar</button><Link href="/dashboard" className="rounded-lg border px-4 py-2 font-semibold">Limpar</Link></div>
  </form>;
}
