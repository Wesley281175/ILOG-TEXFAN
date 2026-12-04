"use client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function SignOutButton() {
  return <button type="button" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold" onClick={async () => { const client = createSupabaseBrowserClient(); if (client) await client.auth.signOut(); window.location.assign("/login"); }}>Sair</button>;
}
