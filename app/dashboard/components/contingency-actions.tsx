"use client";
import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function ContingencyActions({ active }: { active: boolean }) {
  const [message, setMessage] = useState("");
  async function setState(next: boolean) {
    const client = createSupabaseBrowserClient();
    if (!client) { setMessage("Supabase não configurado."); return; }
    const { error } = await client.rpc("set_contingency_state", { p_active: next, p_reason: next ? "Indisponibilidade confirmada do SISPLAN" : null });
    setMessage(error ? "Operação recusada pelo servidor." : "Estado registrado; recarregue para confirmar.");
  }
  return <div className="flex flex-wrap items-center gap-2"><button disabled={active} onClick={() => setState(true)} className="rounded-lg bg-amber-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">Ativar contingência</button><button disabled={!active} onClick={() => setState(false)} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Encerrar contingência</button>{message && <span role="status" className="text-sm text-slate-600">{message}</span>}</div>;
}
