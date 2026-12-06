"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type PocS1Row = {
  semana: string;
  horas: number | null;
  baseline: number | null;
  meta_pct: number | null;
  reducao_pct: number | null;
  situacao: string;
};
export type PocS2Row = {
  semana: string;
  km_real: number | null;
  km_planejado: number | null;
  km_vs_planejado_pct: number | null;
  km_por_parada: number | null;
  baseline: number | null;
  meta_pct: number | null;
  reducao_pct: number | null;
  situacao: string;
};
export type PocS3Row = {
  semana: string;
  ofs_alocadas: number;
  dentro_da_capacidade: number;
  fill_rate_pct: number | null;
  meta_pct: number | null;
  situacao: string;
};
export type PocS4Row = {
  mes: string;
  veiculos_com_custo_km: number;
  total_veiculos: number;
  cobertura_custo_km_pct: number | null;
  adocao_pct: number | null;
  mediana_registro_s: number | null;
  p90_registro_s: number | null;
  situacao_cobertura: string;
  situacao_adocao: string;
  situacao_tempo: string;
};

export type PocRoiPanelProps = {
  s1Rows: PocS1Row[];
  s2Rows: PocS2Row[];
  s3Rows: PocS3Row[];
  s4Rows: PocS4Row[];
  baselineS1: number | null;
  baselineS2: number | null;
  loadError: boolean;
  baselineError: boolean;
};

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

function weekLabel(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function monthLabel(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
}

function Status({ value }: { value: string }) {
  const label = value === "meta_atingida" ? "Meta atingida"
    : value === "abaixo_da_meta" ? "Abaixo da meta"
      : value === "sem_baseline" ? "Sem baseline"
        : value === "sem_dados" ? "Sem dados" : "Sem medição";
  const style = value === "meta_atingida" ? "border-emerald-300 bg-emerald-50 text-emerald-900"
    : value === "abaixo_da_meta" ? "border-amber-300 bg-amber-50 text-amber-900"
      : "border-slate-300 bg-slate-100 text-slate-700";
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>;
}

function EmptyState({ message = "Sem registros para o período. Nenhum valor foi estimado." }: { message?: string }) {
  return <div className="grid h-52 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-600">{message}</div>;
}

function Panel({ title, description, status, children }: {
  title: string;
  description: string;
  status: string;
  children: React.ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900">{title}</h3>
          <p className="mt-1 text-sm text-slate-600">{description}</p>
        </div>
        <Status value={status} />
      </div>
      <div className="mt-4">{children}</div>
    </article>
  );
}

export default function PocRoiPanel({
  s1Rows,
  s2Rows,
  s3Rows,
  s4Rows,
  baselineS1,
  baselineS2,
  loadError,
  baselineError,
}: PocRoiPanelProps) {
  const s1Latest = s1Rows.at(-1);
  const s2Latest = s2Rows.at(-1);
  const s3Latest = s3Rows.at(-1);
  const s4Latest = s4Rows.at(-1);
  const s1Status = baselineError ? "sem_dados" : baselineS1 == null ? "sem_baseline" : s1Latest?.situacao ?? "sem_dados";
  const s2Status = baselineError ? "sem_dados" : baselineS2 == null ? "sem_baseline" : s2Latest?.situacao ?? "sem_dados";
  const s3Status = s3Latest?.situacao ?? "sem_dados";
  const s4MetricStatuses = s4Latest ? [s4Latest.situacao_cobertura, s4Latest.situacao_adocao, s4Latest.situacao_tempo] : [];
  const s4Status = s4MetricStatuses.length === 0 ? "sem_dados"
    : s4MetricStatuses.includes("abaixo_da_meta") ? "abaixo_da_meta"
      : s4MetricStatuses.every((value) => value === "meta_atingida") ? "meta_atingida" : "sem_dados";
  const s1Chart = s1Rows.map((row) => ({ ...row, baseline: row.baseline ?? baselineS1 }));
  const baselineS1Label = baselineError ? "Indisponível" : baselineS1 == null ? "Sem baseline" : `${decimal.format(baselineS1)} h`;
  const baselineS2Label = baselineError ? "Indisponível" : baselineS2 == null ? "Sem baseline" : `${decimal.format(baselineS2)} km/parada`;
  const summaryRows = [
    {
      metric: "S1 · Horas de planejamento",
      period: s1Latest ? weekLabel(s1Latest.semana) : "—",
      current: s1Latest?.horas == null ? "—" : `${decimal.format(s1Latest.horas)} h`,
      baseline: baselineS1Label,
      target: "≥ 50% de redução",
      result: baselineError ? "Indisponível" : baselineS1 == null ? "Não calculada" : s1Latest?.reducao_pct == null ? "Sem medição" : `${number.format(s1Latest.reducao_pct)}% de redução`,
      status: s1Status,
    },
    {
      metric: "S2 · Eficiência por parada",
      period: s2Latest ? weekLabel(s2Latest.semana) : "—",
      current: s2Latest?.km_por_parada == null ? "—" : `${decimal.format(s2Latest.km_por_parada)} km/parada`,
      baseline: baselineS2Label,
      target: "≥ 12% de redução",
      result: baselineError ? "Indisponível" : baselineS2 == null ? "Não calculada" : s2Latest?.reducao_pct == null ? "Sem medição" : `${number.format(s2Latest.reducao_pct)}% de redução`,
      status: s2Status,
    },
    {
      metric: "S3 · Fill rate",
      period: s3Latest ? weekLabel(s3Latest.semana) : "—",
      current: s3Latest?.fill_rate_pct == null ? "—" : `${number.format(s3Latest.fill_rate_pct)}%`,
      baseline: "—",
      target: "≥ 95%",
      result: "—",
      status: s3Status,
    },
    {
      metric: "S4 · Cobertura custo/km",
      period: s4Latest ? monthLabel(s4Latest.mes) : "—",
      current: s4Latest?.cobertura_custo_km_pct == null ? "—" : `${number.format(s4Latest.cobertura_custo_km_pct)}%`,
      baseline: "—",
      target: "100% dos 4 veículos",
      result: "—",
      status: s4Latest?.situacao_cobertura ?? "sem_dados",
    },
    {
      metric: "S4 · Adoção do app",
      period: s4Latest ? monthLabel(s4Latest.mes) : "—",
      current: s4Latest?.adocao_pct == null ? "—" : `${number.format(s4Latest.adocao_pct)}%`,
      baseline: "—",
      target: "≥ 90%",
      result: "—",
      status: s4Latest?.situacao_adocao ?? "sem_dados",
    },
    {
      metric: "S4 · Tempo de registro",
      period: s4Latest ? monthLabel(s4Latest.mes) : "—",
      current: s4Latest?.mediana_registro_s == null ? "—" : `${decimal.format(s4Latest.mediana_registro_s)} s`,
      baseline: "—",
      target: "< 30 s",
      result: "—",
      status: s4Latest?.situacao_tempo ?? "sem_dados",
    },
  ];

  return (
    <section className="space-y-4 rounded-2xl border border-teal-200 bg-teal-50/60 p-5" aria-labelledby="poc-roi-heading">
      <header className="rounded-2xl border border-teal-200 bg-teal-100/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-teal-800">Indicadores fixos da PoC</p>
            <h2 id="poc-roi-heading" className="mt-1 text-xl font-bold text-slate-950">ROI da PoC · S1–S4</h2>
            <p className="mt-1 text-sm text-slate-700">Resultados calculados no servidor a partir das fontes autorizadas. Sem baseline, não calculamos redução.</p>
          </div>
          <span className="rounded-full border border-teal-300 bg-white px-3 py-1 text-xs font-bold text-teal-900">Metas do guia, sem alteração</span>
        </div>
        {loadError && <p role="status" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Uma ou mais consultas do painel não puderam ser carregadas. Os dados ausentes não foram estimados.</p>}
        {baselineError && <p role="status" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Não foi possível verificar as baselines S1/S2; a redução permanece sem cálculo.</p>}
      </header>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="S1 · Redução de horas de planejamento" description="Horas semanais registradas pelo PCP; comparação somente com baseline cadastrada." status={s1Status}>
          {s1Rows.length === 0 ? <EmptyState message={baselineS1 == null ? "Sem baseline ou registros semanais. A redução não foi calculada." : "Baseline cadastrada; sem registros semanais para comparar."} /> : (
            <>
              <p className="mb-2 text-sm text-slate-700">{baselineS1 == null ? "Sem baseline — redução não calculada." : s1Latest?.reducao_pct == null ? "Redução ainda não disponível." : `Redução mais recente: ${number.format(s1Latest.reducao_pct)}% · meta fixa ≥ 50%.`}</p>
              <div className="h-56 w-full" role="img" aria-label="Horas semanais de planejamento comparadas à baseline">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={s1Chart} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="semana" tickFormatter={weekLabel} tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip labelFormatter={(label) => `Semana ${weekLabel(String(label))}`} />
                    <Legend />
                    <Line type="monotone" dataKey="horas" name="Horas registradas" stroke="#0f766e" strokeWidth={2} connectNulls={false} />
                    <Line type="monotone" dataKey="baseline" name="Baseline cadastrada" stroke="#64748b" strokeDasharray="5 5" connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </Panel>

        <Panel title="S2 · Eficiência de rotas" description="Km real e planejado, com distância por parada normalizada pelo volume." status={s2Status}>
          {s2Rows.length === 0 ? <EmptyState message={baselineS2 == null ? "Sem baseline ou medições de rota. A redução não foi calculada." : "Baseline cadastrada; sem medições semanais para comparar."} /> : (
            <>
              <p className="mb-2 text-sm text-slate-700">{baselineS2 == null ? "Sem baseline — redução não calculada." : s2Latest?.reducao_pct == null ? "Redução ainda não disponível." : `Redução mais recente por parada: ${number.format(s2Latest.reducao_pct)}% · meta fixa ≥ 12%.`}</p>
              <div className="h-56 w-full" role="img" aria-label="Quilometragem real comparada à planejada por semana">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={s2Rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="semana" tickFormatter={weekLabel} tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip labelFormatter={(label) => `Semana ${weekLabel(String(label))}`} />
                    <Legend />
                    <Line type="monotone" dataKey="km_real" name="Km real" stroke="#0369a1" strokeWidth={2} connectNulls={false} />
                    <Line type="monotone" dataKey="km_planejado" name="Km planejado" stroke="#94a3b8" strokeDasharray="5 5" connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-xs text-slate-500">Última distância por parada: {s2Latest?.km_por_parada == null ? "sem dados" : `${decimal.format(s2Latest.km_por_parada)} km`}</p>
            </>
          )}
        </Panel>

        <Panel title="S3 · Fill rate de capacidade" description="OFs alocadas dentro da capacidade efetiva do terceiro." status={s3Status}>
          {s3Rows.length === 0 ? <EmptyState /> : (
            <>
              <p className="mb-2 text-sm text-slate-700">Último fill rate: {s3Latest?.fill_rate_pct == null ? "sem dados" : `${number.format(s3Latest.fill_rate_pct)}%`} · meta fixa ≥ 95%.</p>
              <div className="h-56 w-full" role="img" aria-label="Fill rate semanal comparado à meta fixa de 95 por cento">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={s3Rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="semana" tickFormatter={weekLabel} tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                    <Tooltip labelFormatter={(label) => `Semana ${weekLabel(String(label))}`} />
                    <ReferenceLine y={95} stroke="#b45309" strokeDasharray="5 5" label="Meta 95%" />
                    <Bar dataKey="fill_rate_pct" name="Fill rate (%)" fill="#0f766e" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </Panel>

        <Panel title="S4 · Cobertura de custos, adoção e tempo de registro" description="Cobertura da frota, adoção do app e mediana do tempo de registro por mês." status={s4Status}>
          {s4Rows.length === 0 ? <EmptyState /> : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-600">Frota com custo/km</p>
                  <p className="mt-1 text-xl font-bold">{s4Latest?.cobertura_custo_km_pct == null ? "—" : `${number.format(s4Latest.cobertura_custo_km_pct)}%`}</p>
                  <p className="text-xs text-slate-600">Meta fixa 100% dos 4 veículos</p>
                  <Status value={s4Latest?.situacao_cobertura ?? "sem_dados"} />
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-600">Adoção do app</p>
                  <p className="mt-1 text-xl font-bold">{s4Latest?.adocao_pct == null ? "—" : `${number.format(s4Latest.adocao_pct)}%`}</p>
                  <p className="text-xs text-slate-600">Meta fixa ≥ 90%</p>
                  <Status value={s4Latest?.situacao_adocao ?? "sem_dados"} />
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-600">Tempo mediano</p>
                  <p className="mt-1 text-xl font-bold">{s4Latest?.mediana_registro_s == null ? "—" : `${decimal.format(s4Latest.mediana_registro_s)} s`}</p>
                  <p className="text-xs text-slate-600">Meta fixa &lt; 30 s</p>
                  <Status value={s4Latest?.situacao_tempo ?? "sem_dados"} />
                </div>
              </div>
              <div className="mt-4 h-56 w-full" role="img" aria-label="Cobertura de custo por quilômetro e adoção do app por mês">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={s4Rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="mes" tickFormatter={monthLabel} tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                    <Tooltip labelFormatter={(label) => monthLabel(String(label))} />
                    <Legend />
                    <ReferenceLine y={100} stroke="#475569" strokeDasharray="4 4" />
                    <ReferenceLine y={90} stroke="#b45309" strokeDasharray="4 4" />
                    <Line type="monotone" dataKey="cobertura_custo_km_pct" name="Cobertura custo/km (%)" stroke="#0f766e" strokeWidth={2} />
                    <Line type="monotone" dataKey="adocao_pct" name="Adoção (%)" stroke="#7c3aed" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 h-44 w-full" role="img" aria-label="Mediana do tempo de registro comparada à meta de 30 segundos">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={s4Rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="mes" tickFormatter={monthLabel} tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip labelFormatter={(label) => monthLabel(String(label))} />
                    <ReferenceLine y={30} stroke="#b45309" strokeDasharray="5 5" label="Meta 30 s" />
                    <Line type="monotone" dataKey="mediana_registro_s" name="Mediana (s)" stroke="#0369a1" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </Panel>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-4 sm:p-5">
          <h3 className="font-bold text-slate-900">Resumo dos indicadores e metas fixas</h3>
          <p className="mt-1 text-sm text-slate-600">A tabela usa as mesmas respostas S1–S4; “—” indica ausência de medição, sem substituição por zero.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[900px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Indicador</th>
                <th scope="col" className="px-4 py-3">Período</th>
                <th scope="col" className="px-4 py-3">Atual</th>
                <th scope="col" className="px-4 py-3">Baseline</th>
                <th scope="col" className="px-4 py-3">Meta fixa</th>
                <th scope="col" className="px-4 py-3">Resultado</th>
                <th scope="col" className="px-4 py-3">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summaryRows.map((row) => (
                <tr key={row.metric}>
                  <th scope="row" className="px-4 py-3 font-semibold text-slate-900">{row.metric}</th>
                  <td className="px-4 py-3 text-slate-700">{row.period}</td>
                  <td className="px-4 py-3 text-slate-700">{row.current}</td>
                  <td className="px-4 py-3 text-slate-700">{row.baseline}</td>
                  <td className="px-4 py-3 text-slate-700">{row.target}</td>
                  <td className="px-4 py-3 text-slate-700">{row.result}</td>
                  <td className="px-4 py-3"><Status value={row.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
