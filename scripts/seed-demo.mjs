import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const args = new Set(process.argv.slice(2));
const yes = args.has("--yes");
const planOnly = args.has("--plan");
const reset = args.has("--reset");

function fail(message) { throw new Error(`seed-demo bloqueado: ${message}`); }
function projectRefFromUrl(value) { try { return new URL(value).hostname.split(".")[0]; } catch { return ""; } }
function stableId(namespace, value) {
  const hex = createHash("sha256").update(`${namespace}:${value}`).digest("hex").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}
function mulberry32(seed) { let state = seed >>> 0; return () => { state += 0x6D2B79F5; let t = state; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function guardEnvironment() {
  if (process.env.APP_ENV !== "demo") fail("APP_ENV precisa ser demo");
  if (process.env.DEMO_SEED_ENABLED !== "true") fail("DEMO_SEED_ENABLED precisa ser true");
  if (process.env.VERCEL_ENV === "production") fail("VERCEL_ENV=production não é permitido");
  const ref = process.env.SUPABASE_PROJECT_REF;
  const allowed = (process.env.SEED_ALLOWED_PROJECT_REFS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  if (!ref || !allowed.includes(ref)) fail("SUPABASE_PROJECT_REF não está na lista explícita SEED_ALLOWED_PROJECT_REFS");
  if (projectRefFromUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "") !== ref) fail("SUPABASE_PROJECT_REF não coincide com NEXT_PUBLIC_SUPABASE_URL");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) fail("SUPABASE_SERVICE_ROLE_KEY ausente");
  if (!yes) fail("a confirmação --yes é obrigatória");
  return ref;
}

function buildPlan() {
  const random = mulberry32(0x1); // fixed seed: ILOG-DEMO-1
  const cities = ["Gaspar", "São João do Itaperiú", "Blumenau", "Ituporanga", "Brusque", "Itajaí", "Navegantes", "Rio do Sul", "Ilhota", "Luiz Alves"];
  const vehicles = [
    { placa: "DEM1A01", modelo: "Sprinter", capacidade_m3: 14, capacidade_kg: 1060, reserva: false, tipo: "demo", lotes_inverno: 120, lotes_verao: 140, pecas_inverno: 900, pecas_verao: 1050 },
    { placa: "DEM1A02", modelo: "Ducato", capacidade_m3: 7.5, capacidade_kg: 1400, reserva: false, tipo: "demo", lotes_inverno: 120, lotes_verao: 140, pecas_inverno: 900, pecas_verao: 1050 },
    { placa: "DEM1A03", modelo: "Ducato", capacidade_m3: 7.5, capacidade_kg: 1400, reserva: true, tipo: "demo", lotes_inverno: 120, lotes_verao: 140, pecas_inverno: 900, pecas_verao: 1050 },
    { placa: "DEM1A04", modelo: "Fiorino", capacidade_m3: 3.3, capacidade_kg: 650, reserva: false, tipo: "demo", lotes_inverno: 120, lotes_verao: 140, pecas_inverno: 900, pecas_verao: 1050 },
  ];
  const entities = Array.from({ length: 70 }, (_, index) => ({
    id: stableId("entity", index), sisplan_entity_id: `DEMO-ENT-${String(index + 1).padStart(4, "0")}`,
    razao_social: `Terceiro Demo ${String(index + 1).padStart(3, "0")}`, cidade: cities[index % cities.length], uf: "SC",
    mei: index < 50, servicos: [index < 60 ? "costura" : "beneficiamento"], ativo: true, data_origin: "demo", is_demo: true,
  }));
  const ofs = Array.from({ length: 600 }, (_, index) => ({
    id: stableId("of", index), sisplan_record_id: `DEMO-OF-${String(index + 1).padStart(6, "0")}`, numero_of: `DEMO-OF-${String(index + 1).padStart(6, "0")}`,
    entidade_id: entities[index % entities.length].id, quantidade_pecas: 80 + Math.floor(random() * 420), status: ["aguardando_mrp", "em_producao", "concluida"][index % 3], data_origin: "demo", is_demo: true,
  }));
  return { vehicles, entities, ofs, counts: { vehicles: vehicles.length, entities: entities.length, ofs: ofs.length, planChanges: 0, routes: 0 } };
}

async function verifyDatabase(client, projectRef) {
  const { data, error } = await client.from("app_environment").select("name,project_ref").eq("id", true).limit(1).maybeSingle();
  if (error) fail(`não foi possível verificar app_environment: ${error.message}`);
  if (!data || data.name !== "demo" || data.project_ref !== projectRef) fail("app_environment não confirma demo para o projeto permitido");
}

const projectRef = guardEnvironment();
const plan = buildPlan();
console.log(`seed-demo: projeto permitido ${projectRef}; nenhum segredo será impresso`);
console.log(`seed-demo: modo ${reset ? "reset (somente linhas data_origin=demo)" : "upsert"}`);
  console.log(`seed-demo: plano determinístico ${JSON.stringify(plan.counts)}`);
if (planOnly) process.exit(0);
const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
await verifyDatabase(client, projectRef);

async function upsert(table, rows, onConflict) {
  const { error } = await client.from(table).upsert(rows, { onConflict, ignoreDuplicates: false });
  if (error) fail(`${table}: ${error.message}`);
}

async function createDemoUsers() {
  const roles = ["gestor_admin", "distribuidor", "aux_distribuidor", "pcp_consulta", "motorista", "inspetora"];
  const credentials = [];
  for (const role of roles) {
    const email = `demo.${role}@ilog-texfan.com.br`;
    const password = `D3mo-${role}-${createHash("sha256").update(`${projectRef}:${role}`).digest("hex").slice(0, 12)}!`;
    const { data, error } = await client.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { demo_role: role, nome: `Demo ${role}` } });
    if (error && !/already registered|already exists/i.test(error.message)) fail(`auth ${role}: ${error.message}`);
    const userId = data?.user?.id;
    if (userId) credentials.push({ role, email, password, user_id: userId });
  }
  await writeFile(".demo-credentials.local.json", JSON.stringify({ project_ref: projectRef, generated_at: new Date().toISOString(), users: credentials }, null, 2) + "\n", { mode: 0o600 });
}

if (reset) {
  for (const table of ["capacity_allocations", "route_metrics", "fuel_logs", "vehicle_costs", "planning_time_logs", "plan_changes", "route_stops", "roteiros_diarios", "movements", "ordens_fabricacao", "entidades_terceiras"]) {
    const { error } = await client.from(table).delete().eq("is_demo", true);
    if (error && !/column .*is_demo/i.test(error.message)) fail(`${table} reset: ${error.message}`);
  }
}
await upsert("veiculos", plan.vehicles, "placa");
await upsert("entidades_terceiras", plan.entities.map((row) => ({ ...row, source_hash: createHash("sha256").update(JSON.stringify(row)).digest("hex") })), "data_origin,sisplan_entity_id");
await upsert("ordens_fabricacao", plan.ofs.map((row) => ({ ...row, source_hash: createHash("sha256").update(JSON.stringify(row)).digest("hex") })), "data_origin,sisplan_record_id");
await createDemoUsers();
console.log(`seed-demo: escrita concluída para ${plan.counts.vehicles} veículos, ${plan.counts.entities} entidades e ${plan.counts.ofs} OFs; credenciais salvas localmente`);
