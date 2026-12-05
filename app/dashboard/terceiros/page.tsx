import Link from "next/link";
import { redirect } from "next/navigation";
import { canManageThirdPartyConfig } from "@/lib/auth/roles";
import { loadServerProfile } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

export default async function ThirdPartiesPage() {
  const session = await loadServerProfile();
  if (!session) redirect("/login?authError=profile");
  const { profile, supabase } = session;
  if (!canManageThirdPartyConfig(profile)) redirect("/dashboard");

  const [entitiesResult, capacityResult] = await Promise.all([
    supabase
      .from("entidades_terceiras")
      .select("id,sisplan_entity_id,razao_social,cidade,uf,rota_macro,servicos,ativo,data_origin,is_demo")
      .eq("data_origin", "demo")
      .order("razao_social")
      .limit(100),
    supabase
      .from("capacity_slots")
      .select("id,entidade_id,effective_date,turno,servico,produto,complexidade,nominal_pcs,effective_pcs,committed_pcs,data_origin")
      .eq("data_origin", "demo")
      .order("effective_date")
      .limit(200),
  ]);

  const entities = entitiesResult.data ?? [];
  const capacity = capacityResult.data ?? [];
  const entityNames = new Map(entities.map((entity) => [entity.id, entity.razao_social]));

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-teal-800">ILOG · TEXFAN</p>
            <h1 className="mt-1 text-2xl font-bold">Terceiros e capacidade</h1>
            <p className="mt-1 text-sm text-slate-600">Visualização dos dados demo anonimizados. Esta tela não possui ações de gravação.</p>
          </div>
          <Link href="/dashboard" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Voltar ao painel</Link>
        </header>

        {(entitiesResult.error || capacityResult.error) && (
          <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Parte dos dados não pôde ser consultada. Nenhum registro foi alterado.
          </p>
        )}

        <section className="grid gap-4 sm:grid-cols-3">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Terceiros demo</p><p className="mt-2 text-3xl font-bold text-teal-800">{entities.length}</p><p className="mt-1 text-sm text-slate-600">registros anonimizados disponíveis</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Slots demo</p><p className="mt-2 text-3xl font-bold text-teal-800">{capacity.length}</p><p className="mt-1 text-sm text-slate-600">linhas de capacidade consultadas</p></article>
          <article className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Modo da reunião</p><p className="mt-2 text-xl font-bold text-emerald-900">Somente leitura</p><p className="mt-1 text-sm text-emerald-900">Sem criar, editar ou excluir registros</p></article>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5"><h2 className="text-lg font-bold">Terceiros anonimizados</h2><p className="mt-1 text-sm text-slate-600">Origem restrita a <code>demo</code>; CNPJ e dados reais não são exibidos.</p></div>
          {entities.length === 0 ? <p className="p-5 text-sm text-slate-600">Nenhum terceiro demo disponível para este perfil.</p> : <div className="max-h-[32rem] overflow-auto"><table className="min-w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50"><tr>{["Código demo", "Nome anonimizado", "Cidade", "UF", "Rota", "Serviços", "Estado"].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{entities.map((entity) => <tr key={entity.id}><td className="px-4 py-3 font-mono text-xs">{entity.sisplan_entity_id}</td><td className="px-4 py-3 font-semibold">{entity.razao_social}</td><td className="px-4 py-3">{entity.cidade}</td><td className="px-4 py-3">{entity.uf}</td><td className="px-4 py-3">{entity.rota_macro || "—"}</td><td className="px-4 py-3">{Array.isArray(entity.servicos) ? entity.servicos.join(", ") : "—"}</td><td className="px-4 py-3">{entity.ativo ? "Ativo" : "Inativo"}</td></tr>)}</tbody></table></div>}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5"><h2 className="text-lg font-bold">Capacidade demo por slot</h2><p className="mt-1 text-sm text-slate-600">Consulta de capacidade nominal, efetiva e comprometida.</p></div>
          {capacity.length === 0 ? <p className="p-5 text-sm text-slate-600">Nenhum slot demo disponível para este perfil.</p> : <div className="max-h-[32rem] overflow-auto"><table className="min-w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50"><tr>{["Data", "Terceiro", "Turno", "Serviço", "Produto", "Nominal", "Efetiva", "Comprometida"].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{capacity.map((slot) => <tr key={slot.id}><td className="px-4 py-3">{slot.effective_date}</td><td className="px-4 py-3">{entityNames.get(slot.entidade_id) || "Terceiro demo"}</td><td className="px-4 py-3">{slot.turno}</td><td className="px-4 py-3">{slot.servico}</td><td className="px-4 py-3">{slot.produto || "—"}</td><td className="px-4 py-3">{slot.nominal_pcs}</td><td className="px-4 py-3">{slot.effective_pcs}</td><td className="px-4 py-3">{slot.committed_pcs}</td></tr>)}</tbody></table></div>}
        </section>
      </div>
    </main>
  );
}
