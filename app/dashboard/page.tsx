import Link from "next/link";
import { redirect } from "next/navigation";
import { can, hasAnyScope } from "@/lib/auth/capabilities";
import { canManageThirdPartyConfig, canReadOperations, isDriverRole, roleLabel } from "@/lib/auth/roles";
import { loadServerProfile } from "@/lib/auth/server";
import { Filters, type DashboardFilters, type FilterOptions } from "@/app/dashboard/components/filters";
import MpsVariationPanel, { type MpsVariationRow } from "@/app/dashboard/components/mps-variation-panel";
import PocRoiPanel, { type PocRoiPanelProps, type PocS1Row, type PocS2Row, type PocS3Row, type PocS4Row } from "@/app/dashboard/components/poc-roi-panel";
import CatalogPanels, { type CatalogPanelData } from "@/app/dashboard/components/catalog-panels";
import { RouteBoard, type RouteCardData } from "@/app/dashboard/components/route-board";
import MrpFailuresTable from "@/app/dashboard/components/mrp-failures-table";
import { SignOutButton } from "@/app/dashboard/components/sign-out-button";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<{ date?: string; driver?: string; city?: string }> };
type DriverRow = { id: string; nome: string; papel: string };
type CityRow = { cidade: string };
type KanbanRow = {
  roteiro_id: string;
  data_roteiro: string;
  janela: string;
  rota_macro: string | null;
  veiculo_modelo: string | null;
  placa: string | null;
  motorista_id: string | null;
  motorista_nome: string | null;
  motorista_papel: string | null;
  stop_id: string;
  ordem_parada: number;
  stop_status: string;
  movement_id: string | null;
  entidade_id: string | null;
  terceiro: string | null;
  cidade: string | null;
  rota_sugerida: string | null;
  movimento_tipo: "delivery" | "pickup" | "both" | null;
  movimento_pecas: number | null;
  numero_of: string | null;
  referencia_produto: string | null;
  data_origin: string | null;
  total_rows: number;
};
type IntegrationRun = {
  id: string;
  source: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  records_read: number;
  batch_size: number;
  cursor_value: string | null;
  error_message: string | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

type CatalogSpec = { id: string; title: string; description: string; view: string; scope: string; columns: string[]; scopes: string[] };
const CATALOG_SPECS: CatalogSpec[] = [
  { id: "MPS-G1", title: "Programação por célula", description: "Gantt de OFs e células de produção.", view: "vw_mps_gantt", scope: "mps_full", columns: ["numero_of", "celula", "inicio", "fim", "status"], scopes: ["mps_full", "gestao"] },
  { id: "MPS-T1", title: "Rastreabilidade OF × entidade", description: "Quantidade, prazo e status da OF.", view: "vw_mps_rastreabilidade", scope: "mps_t1", columns: ["numero_of", "entidade", "quantidade_pecas", "prazo_entrega", "status"], scopes: ["mps_t1", "mps_full", "gestao"] },
  { id: "MPS-C", title: "Disponibilidade após o corte", description: "Programação e peças disponíveis após o corte.", view: "rpc_mps_disponibilidade_pos_corte", scope: "mps_full", columns: ["effective_date", "turno", "servico", "effective_pcs", "committed_pcs", "disponivel_pcs"], scopes: ["mps_full", "gestao"] },
  { id: "TMS-G1", title: "Densidade de coletas e entregas", description: "Pontos autorizados de parada por coordenada.", view: "vw_tms_densidade", scope: "tms_full", columns: ["cidade", "latitude", "longitude", "total_paradas", "movimento_tipo"], scopes: ["tms_full", "gestao"] },
  { id: "TMS-G2", title: "Ocupação de carga", description: "Capacidade cadastral versus carga alocada.", view: "vw_tms_ocupacao_carga", scope: "tms_full", columns: ["data_roteiro", "veiculo", "capacidade_pecas", "carga_pecas", "ocupacao_pct"], scopes: ["tms_full", "gestao"] },
  { id: "TMS-T1", title: "Roteiro diário e Kanban", description: "Roteiro agrupado por veículo e motorista; filtro de cidade é aplicado na RPC.", view: "vw_tms_roteiro_diario", scope: "tms_t1", columns: ["roteiro_id", "motorista_nome", "cidade", "terceiro", "stop_status"], scopes: ["tms_t1", "tms_full", "gestao"] },
  { id: "VMI-G1", title: "Matriz de capacidade", description: "Capacidade nominal, efetiva e OFs comprometidas.", view: "vw_vmi_matriz_capacidade", scope: "vmi_full", columns: ["entidade", "capacidade_nominal", "capacidade_efetiva", "ofs_comprometidas"], scopes: ["vmi_full", "gestao"] },
  { id: "VMI-G2", title: "Disponibilidade da rede", description: "Células por rota e dia, incluindo calendário factual.", view: "vw_vmi_heatmap_disponibilidade", scope: "vmi_full", columns: ["cidade", "effective_date", "disponibilidade", "capacidade_extra"], scopes: ["vmi_full", "gestao"] },
  { id: "VMI-T1", title: "Produção terceirizada", description: "Produção e parametrização sem expor CNPJ em escopos de leitura.", view: "vw_vmi_producao_terceirizada", scope: "vmi_t1", columns: ["entidade", "servico", "quantidade_pecas", "status", "tempo_medio_execucao"], scopes: ["vmi_t1", "vmi_full", "gestao"] },
  { id: "VMI-M", title: "Estoque e movimentações", description: "Carga e descarga a partir dos movimentos demo autorizados.", view: "vw_vmi_movimentos", scope: "vmi_full", columns: ["entidade", "movement_type", "quantity_pieces", "status", "created_at"], scopes: ["vmi_full", "gestao"] },
  { id: "FMS-G1", title: "Custo por veículo", description: "Combustível, manutenção e folha rateada.", view: "vw_fms_custo_veiculo", scope: "fms", columns: ["competencia", "veiculo", "combustivel", "manutencao", "custo_total"], scopes: ["fms", "gestao"] },
  { id: "FMS-G2", title: "Produtividade quilométrica", description: "Km mensal e entregas realizadas.", view: "vw_fms_produtividade_km", scope: "fms", columns: ["mes", "km_real", "entregas", "km_por_entrega"], scopes: ["fms", "gestao"] },
  { id: "FMS-T1", title: "Scorecard do motorista", description: "Aderência, consumo e ocorrências conforme escopo.", view: "vw_fms_scorecard", scope: "fms", columns: ["motorista", "placa", "aderencia_pct", "consumo_medio_km_l", "ocorrencias"], scopes: ["fms", "gestao"] },
];

function isValidDate(value: string | undefined): value is string {
  if (!value || !DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function todayInBrazil() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

function daysFrom(value: string, offset: number) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

function toCard(row: KanbanRow): RouteCardData {
  const vehicleLabel = row.placa
    ? `${row.veiculo_modelo ?? "Veículo"} · ${row.placa}`
    : "Veículo não identificado";
  return {
    id: row.movement_id ?? `${row.roteiro_id}:${row.stop_id}:sem-movimento`,
    vehicleLabel,
    driverName: row.motorista_nome ?? "Motorista não atribuído",
    driverRole: row.motorista_papel && row.motorista_papel in {
      gestor_admin: 1, distribuidor: 1, aux_distribuidor: 1, pcp_consulta: 1, motorista: 1, inspetora: 1,
    } ? roleLabel(row.motorista_papel as Parameters<typeof roleLabel>[0]) : "Equipe de campo",
    suggestedRoute: row.rota_sugerida || row.rota_macro || "Rota sem nome",
    thirdParty: row.terceiro ?? "Terceiro não identificado",
    city: row.cidade ?? "",
    reference: row.referencia_produto ?? "",
    quantityPieces: Number(row.movimento_pecas ?? 0),
    orderReference: row.numero_of ?? "Sem OF vinculada",
    status: row.stop_status,
    movementType: row.movimento_tipo,
    dataOrigin: row.data_origin,
  };
}

async function readDemoRoutes(supabase: any, selectedDate: string): Promise<KanbanRow[]> {
  type DemoRoute = { id: string; data_roteiro: string; janela: string | null; rota_macro: string | null; veiculo_id: string | null; motorista_id: string | null };
  type DemoVehicle = { id: string; modelo: string | null; placa: string | null };
  type DemoDriver = { id: string; nome: string | null; papel: string | null };
  type DemoStop = { id: string; roteiro_id: string; entidade_id: string | null; ordem_parada: number; status: string | null };
  type DemoEntity = { id: string; razao_social: string | null; cidade: string | null; rota_macro: string | null };
  type DemoMovement = { id: string; stop_id: string; tipo: string | null; quantidade_pecas: number | null; of_id: string | null };
  type DemoOrder = { id: string; numero_of: string | null; referencia_produto: string | null };
  const { data: routes } = await supabase
    .from("roteiros_diarios")
    .select("id,data_roteiro,janela,rota_macro,veiculo_id,motorista_id")
    .eq("data_roteiro", selectedDate)
    .limit(50);
  const typedRoutes = (routes ?? []) as DemoRoute[];
  if (!typedRoutes.length) return [];

  const routeIds = typedRoutes.map((route) => route.id);
  const vehicleIds = typedRoutes.map((route) => route.veiculo_id).filter((id): id is string => Boolean(id));
  const driverIds = typedRoutes.map((route) => route.motorista_id).filter((id): id is string => Boolean(id));
  const [stopsResult, vehiclesResult, driversResult] = await Promise.all([
    supabase.from("route_stops").select("id,roteiro_id,entidade_id,ordem_parada,status").in("roteiro_id", routeIds).order("ordem_parada").limit(200),
    supabase.from("veiculos").select("id,modelo,placa").in("id", vehicleIds).limit(50),
    supabase.from("perfis_usuarios").select("id,nome,papel").in("id", driverIds).limit(50),
  ]);
  const stops = (stopsResult.data ?? []) as DemoStop[];
  if (!stops.length) return [];
  const entityIds = [...new Set(stops.map((stop) => stop.entidade_id).filter((id): id is string => Boolean(id)))];
  const [entitiesResult, movementsResult] = await Promise.all([
    supabase.from("entidades_terceiras").select("id,razao_social,cidade,rota_macro").in("id", entityIds).limit(200),
    supabase.from("movements").select("id,stop_id,tipo,quantidade_pecas,of_id").in("stop_id", stops.map((stop) => stop.id)).limit(300),
  ]);
  const movements = (movementsResult.data ?? []) as DemoMovement[];
  const ofIds = [...new Set(movements.map((movement) => movement.of_id).filter((id): id is string => Boolean(id)))];
  const { data: ofs } = ofIds.length ? await supabase.from("ordens_fabricacao").select("id,numero_of,referencia_produto").in("id", ofIds).limit(300) : { data: [] };
  const routeById = new Map(typedRoutes.map((route) => [route.id, route]));
  const vehicleById = new Map(((vehiclesResult.data ?? []) as DemoVehicle[]).map((vehicle) => [vehicle.id, vehicle]));
  const driverById = new Map(((driversResult.data ?? []) as DemoDriver[]).map((driver) => [driver.id, driver]));
  const entityById = new Map(((entitiesResult.data ?? []) as DemoEntity[]).map((entity) => [entity.id, entity]));
  const ofById = new Map(((ofs ?? []) as DemoOrder[]).map((of) => [of.id, of]));
  const movementsByStop = new Map<string, DemoMovement[]>();
  for (const movement of movements) movementsByStop.set(movement.stop_id, [...(movementsByStop.get(movement.stop_id) ?? []), movement]);

  return stops.flatMap((stop) => {
    const route = routeById.get(stop.roteiro_id);
    if (!route) return [];
    const vehicle = route.veiculo_id ? vehicleById.get(route.veiculo_id) : undefined;
    const driver = route.motorista_id ? driverById.get(route.motorista_id) : undefined;
    const entity = stop.entidade_id ? entityById.get(stop.entidade_id) : undefined;
    const movements = movementsByStop.get(stop.id) ?? [null];
    return movements.map((movement) => {
      const order = movement?.of_id ? ofById.get(movement.of_id) : null;
      const movementType = movement?.tipo === "delivery" || movement?.tipo === "pickup" || movement?.tipo === "both" ? movement.tipo : null;
      return {
        roteiro_id: route.id, data_roteiro: route.data_roteiro, janela: route.janela ?? "não informado", rota_macro: route.rota_macro,
        veiculo_modelo: vehicle?.modelo ?? null, placa: vehicle?.placa ?? null, motorista_id: driver?.id ?? null,
        motorista_nome: driver?.nome ?? null, motorista_papel: driver?.papel ?? null, stop_id: stop.id,
        ordem_parada: stop.ordem_parada, stop_status: stop.status ?? "planned", movement_id: movement?.id ?? null,
        entidade_id: entity?.id ?? null, terceiro: entity?.razao_social ?? null, cidade: entity?.cidade ?? null,
        rota_sugerida: entity?.rota_macro ?? null, movimento_tipo: movementType,
        movimento_pecas: movement?.quantidade_pecas ?? null, numero_of: order?.numero_of ?? null,
        referencia_produto: order?.referencia_produto ?? null, data_origin: "demo", total_rows: 0,
      } satisfies KanbanRow;
    });
  });
}

async function readCatalog(supabase: any, profile: Parameters<typeof hasAnyScope>[0]) {
  const panels: CatalogPanelData[] = [];
  for (const spec of CATALOG_SPECS) {
    if (!hasAnyScope(profile, spec.scopes)) continue;
    const result = spec.view.startsWith("rpc_")
      ? await supabase.rpc(spec.view)
      : await supabase.from(spec.view).select("*").limit(100);
    const { data, error } = result;
    panels.push({ id: spec.id, title: spec.title, description: spec.description, scope: spec.scope, columns: spec.columns, rows: (data ?? []) as Record<string, unknown>[], loadError: Boolean(error) });
  }
  return panels;
}

export default async function DashboardPage({ searchParams }: PageProps) {
  const session = await loadServerProfile();
  if (!session) redirect("/login?authError=profile");

  const { profile, supabase } = session;
  if (isDriverRole(profile.papel)) redirect("/driver");
  if (!canReadOperations(profile)) redirect("/login?authError=profile");

  const params = await searchParams;
  const selectedDate = isValidDate(params.date) ? params.date : todayInBrazil();
  const requestedDriver = params.driver && UUID_PATTERN.test(params.driver) ? params.driver : "";
  const requestedCity = (params.city ?? "").trim().slice(0, 120);

  const [driverResult, cityResult] = await Promise.all([
    supabase.rpc("rpc_equipe_campo"),
    supabase.from("vw_cidades_operacao").select("cidade").order("cidade").limit(500),
  ]);
  const driverRows = (driverResult.data ?? []) as DriverRow[];
  const cityRows = (cityResult.data ?? []) as CityRow[];
  const validDriver = driverRows.some((driver) => driver.id === requestedDriver) ? requestedDriver : "";
  const validCity = cityRows.some((city) => city.cidade === requestedCity) ? requestedCity : "";
  const options: FilterOptions = {
    drivers: driverRows.map((driver) => ({ id: driver.id, name: driver.nome, role: driver.papel })),
    cities: [...new Set(cityRows.map((row) => row.cidade.trim()).filter(Boolean))],
  };

  const { data: routeData, error: routesError } = await supabase.rpc("rpc_kanban_routes", {
    p_date: selectedDate,
    p_driver: validDriver || null,
    p_city: validCity || null,
    p_limit: 200,
    p_offset: 0,
  });
  const rows = ((routeData?.length ? routeData : await readDemoRoutes(supabase, selectedDate)) ?? []) as KanbanRow[];
  const cards = rows.map(toCard);
  const totalRows = Number(rows[0]?.total_rows ?? 0);
  const truncated = !routesError && totalRows > rows.length;
  const routeLoadFailed = Boolean(routesError && rows.length === 0);
  const filters: DashboardFilters = { driverId: validDriver, city: validCity, date: selectedDate };

  let mpsVariationData: { rows: MpsVariationRow[]; loadError: boolean } | null = null;
  if (hasAnyScope(profile, ["mps_full", "gestao"])) {
    const mpsToday = todayInBrazil();
    const { data, error } = await supabase
      .from("vw_mps_variacao_plano")
      .select("plan_date,causa,ofs_alteradas")
      .gte("plan_date", daysFrom(mpsToday, -179))
      .lte("plan_date", mpsToday)
      .order("plan_date", { ascending: false })
      .limit(720);
    mpsVariationData = {
      rows: (data ?? []) as MpsVariationRow[],
      loadError: Boolean(error),
    };
  }

  let integrationRuns: IntegrationRun[] = [];
  let integrationError = false;
  if (profile.papel === "gestor_admin") {
    const { data, error } = await supabase
      .from("integration_runs")
      .select("id,source,status,started_at,finished_at,records_read,batch_size,cursor_value,error_message")
      .order("started_at", { ascending: false })
      .limit(5);
    integrationRuns = (data ?? []) as IntegrationRun[];
    integrationError = Boolean(error);
  }

  let pocRoiData: PocRoiPanelProps | null = null;
  const canReadPocRoi = can(profile, "ler_gerencial") || hasAnyScope(profile, ["roi", "gestao"]);
  if (canReadPocRoi) {
    const [s1, s2, s3, s4, baselineResult] = await Promise.all([
      supabase.rpc("rpc_poc_s1_horas_planejamento"),
      supabase.rpc("rpc_poc_s2_eficiencia_rotas"),
      supabase.rpc("rpc_poc_s3_fill_rate"),
      supabase.rpc("rpc_poc_s4_custos_adocao"),
      supabase.from("poc_baselines")
        .select("indicator,baseline_value")
        .in("indicator", ["S1_HORAS_PLANEJAMENTO_SEMANA", "S2_KM_POR_PARADA"])
        .order("registered_at", { ascending: false })
        .limit(20),
    ]);
    const baselineByIndicator = new Map<string, number>();
    for (const row of baselineResult.data ?? []) {
      if (row.baseline_value == null) continue;
      const value = Number(row.baseline_value);
      if (!baselineByIndicator.has(row.indicator) && Number.isFinite(value) && value > 0) baselineByIndicator.set(row.indicator, value);
    }
    const baselineS1 = baselineByIndicator.get("S1_HORAS_PLANEJAMENTO_SEMANA") ?? null;
    const baselineS2 = baselineByIndicator.get("S2_KM_POR_PARADA") ?? null;
    const s1Rows = ((s1.data ?? []) as PocS1Row[]).map((row) => baselineResult.error
      ? { ...row, baseline: null, reducao_pct: null, situacao: "sem_dados" }
      : baselineS1 == null
        ? { ...row, baseline: null, reducao_pct: null, situacao: "sem_baseline" }
        : { ...row, baseline: baselineS1 });
    const s2Rows = ((s2.data ?? []) as PocS2Row[]).map((row) => baselineResult.error
      ? { ...row, baseline: null, reducao_pct: null, situacao: "sem_dados" }
      : baselineS2 == null
        ? { ...row, baseline: null, reducao_pct: null, situacao: "sem_baseline" }
        : { ...row, baseline: baselineS2 });
    pocRoiData = {
      s1Rows,
      s2Rows,
      s3Rows: (s3.data ?? []) as PocS3Row[],
      s4Rows: (s4.data ?? []) as PocS4Row[],
      baselineS1,
      baselineS2,
      loadError: Boolean(s1.error || s2.error || s3.error || s4.error),
      baselineError: Boolean(baselineResult.error),
    };
  }

  const catalogPanels = await readCatalog(supabase, profile);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-teal-800">ILOG · TEXFAN</p>
            <h1 className="mt-1 text-2xl font-bold">Painel de operação</h1>
            <p className="mt-1 text-sm text-slate-600">{profile.nome} · {roleLabel(profile.papel)} · visualização conforme perfil</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(can(profile, "editar_propostas") || can(profile, "aprovar_propostas")) && (
              <Link href="/dashboard/propostas" className="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-center text-sm font-semibold">
                Propostas de rota
              </Link>
            )}
            {can(profile, "admin_sistema") && (
              <Link href="/dashboard/contingencia" className="min-h-10 rounded-lg border border-amber-300 px-4 py-2 text-center text-sm font-semibold text-amber-900">
                Contingência SISPLAN
              </Link>
            )}
            {canManageThirdPartyConfig(profile) && (
              <Link href="/dashboard/terceiros" className="min-h-10 rounded-lg bg-teal-800 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-teal-700">
                Terceiros e capacidade
              </Link>
            )}
            <SignOutButton />
          </div>
        </header>

        {mpsVariationData && <MpsVariationPanel {...mpsVariationData} />}

        <MrpFailuresTable />

        <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5" aria-labelledby="routes-heading">
          <div>
            <h2 id="routes-heading" className="text-xl font-bold">Roteiros do dia</h2>
            <p className="text-sm text-slate-600">Kanban somente leitura; filtros e limite são processados no banco.</p>
          </div>
          <Filters options={options} initial={filters} />
          {driverResult.error || cityResult.error ? (
            <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              Não foi possível carregar todas as opções de filtro. Nenhum nome de pessoa será usado como cidade.
            </p>
          ) : null}
          {truncated && (
            <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              Resultado truncado ({rows.length} de {totalRows} movimentos). Refine os filtros para ver os demais.
            </p>
          )}
          {routeLoadFailed ? (
            <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
              Não foi possível consultar os roteiros autorizados. Nenhum dado foi alterado.
            </p>
          ) : (
            <RouteBoard cards={cards} />
          )}
        </section>

        <CatalogPanels panels={catalogPanels} />
        {pocRoiData && <PocRoiPanel {...pocRoiData} />}

        {profile.papel === "gestor_admin" && (
          <section className="rounded-2xl border border-slate-300 bg-slate-100 p-5" aria-labelledby="integration-status-heading">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 id="integration-status-heading" className="text-lg font-bold">Integração SISPLAN</h2>
                <p className="text-sm text-slate-600">Somente leitura · sincronização bloqueada até validação formal do mapeamento</p>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Bloqueada</span>
            </div>
            {integrationError ? (
              <p role="status" className="mt-3 text-sm text-red-800">Não foi possível consultar o histórico de integração.</p>
            ) : integrationRuns.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">Nenhuma execução registrada.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-200">
                {integrationRuns.map((run) => (
                  <li key={run.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                    <span>{run.status} · {run.records_read} registro(s) · {new Date(run.started_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                    {run.error_message && <span className="font-mono text-xs text-red-700">{run.error_message}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
