"use client";
import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function ProposalActions({ id, canDecide }: { id: string; canDecide: boolean }) {
  const [message, setMessage] = useState("");
  if (!canDecide) return null;
  async function decide(decision: "aprovar" | "rejeitar") {
    const client = createSupabaseBrowserClient();
    if (!client) { setMessage("Supabase não configurado."); return; }
    const { error } = await client.rpc("decide_route_change_proposal", { p_id: id, p_decisao: decision, p_nota: decision === "rejeitar" ? "Revisar antes de efetivar" : null });
    setMessage(error ? "A decisão foi recusada pelo servidor." : "Decisão registrada; recarregue para confirmar o status.");
  }
  return <div className="flex flex-wrap items-center gap-2"><button className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => decide("aprovar")}>Aprovar</button><button className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => decide("rejeitar")}>Rejeitar</button>{message && <span className="text-xs text-slate-600" role="status">{message}</span>}</div>;
}
