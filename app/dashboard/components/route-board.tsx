export type RouteCardData = { id: string; vehicleLabel: string; driverName: string; driverRole: string; suggestedRoute: string; thirdParty: string; city: string; reference: string; quantityPieces: number; orderReference: string; status: string; movementType: string | null; dataOrigin: string | null };

export function RouteBoard({ cards }: { cards: RouteCardData[] }) {
  if (!cards.length) return <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">Nenhum movimento autorizado para os filtros selecionados.</div>;
  return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{cards.map((card) => <article key={card.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">{card.vehicleLabel}</h3><p className="text-sm text-slate-600">{card.driverName} · {card.driverRole}</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">{card.status}</span></div>
    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-slate-500">Cidade</dt><dd className="font-semibold">{card.city || "—"}</dd></div><div><dt className="text-slate-500">Terceiro</dt><dd className="font-semibold">{card.thirdParty}</dd></div><div><dt className="text-slate-500">Rota</dt><dd>{card.suggestedRoute}</dd></div><div><dt className="text-slate-500">OF / peças</dt><dd>{card.orderReference} · {card.quantityPieces}</dd></div></dl>
  </article>)}</div>;
}
