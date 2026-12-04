import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Profile } from "./capabilities";

export async function loadServerProfile() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("perfis_usuarios")
    .select("id,nome,papel,unidade,ativo,inspetora,escopos")
    .eq("id", user.id)
    .eq("ativo", true)
    .maybeSingle();
  if (!data) return null;
  return { supabase, profile: data as Profile };
}
