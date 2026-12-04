import { redirect } from "next/navigation";
import Link from "next/link";
import { loadServerProfile } from "@/lib/auth/server";
import { can } from "@/lib/auth/capabilities";
import { ProposalActions } from "@/app/dashboard/components/proposal-actions";

export const dynamic = "force-dynamic";

export default async function PropostasPage() {
  const session = await loadServerProfile();
  if (!session) redirect("/login?authError=profile");
  const { profile, supabase } = session;
  if (!can(profile, "editar_propostas") && !can(profile, "aprovar_propostas")) redirect("/dashboard");
  const { data, error } = await supabase.from("route_change_proposals").select("id,roteiro_id,base_version,status,titulo,justificativa,created_at,submitted_at").order("created_at", { ascending: false }).limit(100);
  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900"><div className="mx-auto max-w-6xl space-y-5"><header className="flex items-center justify-between rounded-2xl border bg-white p-5"><div><p className="text-xs font-bold uppercase tracking-wide text-teal-800">ILOG · TEXFAN</p><h1 className="text-2xl font-bold">Propostas de alteração de rota</h1><p className="text-sm text-slate-600">Auxiliar prepara e envia; somente distribuidor/admin decide. A versão é validada no servidor.</p></div><Link href="/dashboard" className="rounded-lg border px-4 py-2 text-sm font-semibold">Voltar</Link></header>{error ? <p className="rounded-xl border border-amber-300 bg-amber-50 p-4">Não foi possível ler propostas autorizadas.</p> : !data?.length ? <p className="rounded-xl border border-dashed bg-white p-8 text-center text-slate-600">Nenhuma proposta registrada.</p> : <div className="space-y-3">{data.map((proposal) => <article key={proposal.id} className="rounded-xl border bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold">{proposal.titulo}</h2><p className="text-sm text-slate-600">Roteiro {proposal.roteiro_id} · versão-base {proposal.base_version}</p><p className="mt-2 text-sm">{proposal.justificativa || "Sem justificativa"}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{proposal.status}</span></div>{proposal.status === "enviada" && <div className="mt-3"><ProposalActions id={proposal.id} canDecide={can(profile, "aprovar_propostas")} /></div>}</article>)}</div>}</div></main>;
}
