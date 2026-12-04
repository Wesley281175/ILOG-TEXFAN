export type Profile = {
  id: string;
  nome: string;
  papel: "gestor_admin" | "distribuidor" | "aux_distribuidor" | "pcp_consulta" | "motorista" | "inspetora";
  unidade?: string | null;
  ativo?: boolean;
  inspetora?: boolean;
  escopos?: string[] | null;
};

const capabilities: Record<Profile["papel"], string[]> = {
  gestor_admin: ["ler_gerencial", "admin_sistema", "editar_planejamento", "aprovar_propostas", "editar_propostas", "ver_auditoria"],
  distribuidor: ["ler_gerencial", "editar_planejamento", "aprovar_propostas", "editar_propostas"],
  aux_distribuidor: ["ler_gerencial", "editar_planejamento", "editar_propostas"],
  pcp_consulta: ["ler_operacao"],
  motorista: ["ler_rota", "registrar_evento"],
  inspetora: ["ler_rota", "registrar_evento", "inspecionar"],
};

export function can(profile: Profile, capability: string) {
  return capabilities[profile.papel]?.includes(capability) ?? false;
}

export function hasAnyScope(profile: Profile, scopes: string[]) {
  const own = new Set(profile.escopos ?? []);
  return scopes.some((scope) => own.has(scope)) || profile.papel === "gestor_admin";
}
