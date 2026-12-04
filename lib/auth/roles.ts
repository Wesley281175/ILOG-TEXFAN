import type { Profile } from "./capabilities";

export function isDriverRole(role: Profile["papel"]) {
  return role === "motorista" || role === "inspetora";
}

export function roleLabel(role: Profile["papel"]) {
  return ({
    gestor_admin: "Gestor administrador",
    distribuidor: "Distribuidor",
    aux_distribuidor: "Auxiliar de distribuição",
    pcp_consulta: "PCP / consulta",
    motorista: "Motorista",
    inspetora: "Inspetora",
  } satisfies Record<Profile["papel"], string>)[role];
}

export function canReadOperations(profile: Profile) {
  return ["gestor_admin", "distribuidor", "aux_distribuidor", "pcp_consulta", "inspetora"].includes(profile.papel);
}

export function canManageThirdPartyConfig(profile: Profile) {
  return profile.papel === "gestor_admin" || profile.papel === "distribuidor" || profile.papel === "aux_distribuidor";
}
