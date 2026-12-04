import { redirect } from "next/navigation";
import Link from "next/link";
import { loadServerProfile } from "@/lib/auth/server";
import { can } from "@/lib/auth/capabilities";
import { ContingencyActions } from "@/app/dashboard/components/contingency-actions";

export const dynamic = "force-dynamic";

export default async function ContingenciaPage() {
  const session = await loadServerProfile();
  if (!session) redirect("/login?authError=profile");
  const { profile, supabase } = session;
  if (!can(profile, "admin_sistema")) redirect("/dashboard");
  const [{ data: state, error: stateError }, { data: imports, error: importsError }] = await Promise.all([
    supabase.from("sisplan_contingency_state").select("active,reason,activated_at,updated_at").eq("id", true).maybeSingle(),
    supabase.from("contingency_imports").select("id,source_type,file_name,status,rows_total,rows_valid,rows_rejected,imported_at").order("imported_at", { ascending: false }).limit(50),
  ]);
  const active = Boolean(state?.active);
  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900"><div className="mx-auto max-w-6xl space-y-5"><header className="flex items-center justify-between rounded-2xl border bg-white p-5"><div><p className="text-xs font-bold uppercase tracking-wide text-teal-800">ILOG · TEXFAN</p><h1 className="text-2xl font-bold">Contingência SISPLAN</h1><p className="text-sm text-slate-600">Fluxo exclusivo do admin. API permanece sem escrita e a sincronização continua bloqueada.</p></div><Link href="/dashboard" className="rounded-lg border px-4 py-2 text-sm font-semibold">Voltar</Link></header><section className="rounded-2xl border bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-bold">Estado atual</h2><p className="mt-1 text-sm text-slate-600">{state?.reason || "Nenhuma razão registrada."}</p></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${active ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>{active ? "Ativa" : "Inativa"}</span></div><div className="mt-4"><ContingencyActions active={active} /></div>{stateError && <p className="mt-3 text-sm text-amber-900">Estado não pôde ser consultado.</p>}</section><section className="overflow-hidden rounded-2xl border bg-white"><div className="border-b p-5"><h2 className="font-bold">Importações de contingência</h2><p className="text-sm text-slate-600">Arquivos e hashes devem ser validados antes da promoção; nada é mesclado silenciosamente.</p></div>{importsError || !imports?.length ? <p className="p-5 text-sm text-slate-600">Nenhuma importação registrada.</p> : <div className="overflow-auto"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50"><tr>{["Arquivo","Tipo","Estado","Linhas válidas","Importado em"].map((h) => <th className="px-4 py-3" key={h}>{h}</th>)}</tr></thead><tbody className="divide-y">{imports.map((item) => <tr key={item.id}><td className="px-4 py-3">{item.file_name}</td><td className="px-4 py-3">{item.source_type}</td><td className="px-4 py-3 font-semibold">{item.status}</td><td className="px-4 py-3">{item.rows_valid}/{item.rows_total}</td><td className="px-4 py-3">{new Date(item.imported_at).toLocaleString("pt-BR")}</td></tr>)}</tbody></table></div>}</section></div></main>;
}
