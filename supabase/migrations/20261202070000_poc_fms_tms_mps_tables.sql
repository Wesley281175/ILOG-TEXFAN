-- Veículos: capacidade é DADO CADASTRAL (não converter lote em peso/volume sem regra validada).
alter table public.veiculos
  add column if not exists tipo text,
  add column if not exists reserva boolean not null default false,
  add column if not exists capacidade_m3 numeric(6,2),
  add column if not exists capacidade_kg numeric(8,2),
  add column if not exists lotes_inverno integer,
  add column if not exists lotes_verao integer,
  add column if not exists pecas_inverno integer,
  add column if not exists pecas_verao integer;

create table if not exists public.operational_parameters (
  chave text primary key,
  valor jsonb not null,
  updated_by uuid references public.perfis_usuarios(id),
  updated_at timestamptz not null default now()
);
-- Somente o que a Texfan informou. Temporada (inverno/verão) é escolhida pelo distribuidor: chave 'temporada' {"atual":"inverno"}.
insert into public.operational_parameters (chave, valor) values
  ('raio_km', '200'::jsonb),
  ('janelas_liberacao', '{"litoral_gaspar_blumenau":["07:00","13:00"],"alto_vale":["15:00"],"alto_vale_saida":"05:00"}'::jsonb)
on conflict (chave) do nothing;

create table if not exists public.plan_changes (            -- MPS-G2
  id uuid primary key default gen_random_uuid(),
  plan_date date not null,
  of_id uuid references public.ordens_fabricacao(id),
  change_type text not null check (change_type in ('reprogramacao','cancelamento','inclusao','prioridade','quantidade')),
  causa text not null check (causa in ('falha_mrp','atraso_material','prioridade','outros')),
  detalhe text,
  registered_by uuid references public.perfis_usuarios(id) default auth.uid(),
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create table if not exists public.planning_time_logs (       -- S1
  id uuid primary key default gen_random_uuid(),
  work_date date not null,
  user_id uuid not null default auth.uid() references public.perfis_usuarios(id),
  minutes integer not null check (minutes between 1 and 1440),
  activity text not null check (activity in ('replanejamento','programacao')),
  note text,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create table if not exists public.route_metrics (            -- TMS-G2 / FMS / S2 (desnormalizada de propósito)
  roteiro_id uuid primary key references public.roteiros_diarios(id),
  data_roteiro date not null,
  veiculo_id uuid references public.veiculos(id),
  motorista_id uuid references public.perfis_usuarios(id),
  km_planejado numeric(8,1),
  km_real numeric(8,1),
  coletas integer not null default 0,
  entregas integer not null default 0,
  aderencia_pct numeric(5,2) check (aderencia_pct between 0 and 100),
  saida_real timestamptz,
  retorno_real timestamptz,
  is_demo boolean not null default false
);
create table if not exists public.fuel_logs (                -- FMS (ERP quando houver contrato; até lá: contingência/demo)
  id uuid primary key default gen_random_uuid(),
  veiculo_id uuid not null references public.veiculos(id),
  fuel_date date not null,
  odometro_km numeric(10,1),
  litros numeric(8,2) not null check (litros > 0),
  valor_total numeric(10,2) not null check (valor_total >= 0),
  is_demo boolean not null default false
);
create table if not exists public.vehicle_costs (            -- folha SEMPRE rateada por veículo/mês (nunca por pessoa)
  id uuid primary key default gen_random_uuid(),
  veiculo_id uuid not null references public.veiculos(id),
  competencia date not null check (competencia = date_trunc('month', competencia)::date),
  categoria text not null check (categoria in ('manutencao','folha_rateada','outros')),
  valor numeric(12,2) not null check (valor >= 0),
  descricao text,
  is_demo boolean not null default false,
  unique (veiculo_id, competencia, categoria)
);
create table if not exists public.capacity_allocations (     -- S3 (fill rate) e VMI-G1
  id uuid primary key default gen_random_uuid(),
  of_id uuid not null references public.ordens_fabricacao(id),
  slot_id uuid not null references public.capacity_slots(id),
  pecas integer not null check (pecas > 0),
  allocated_at timestamptz not null default now(),
  within_capacity boolean not null default false,
  is_demo boolean not null default false
);
create or replace function private.set_allocation_within_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_eff integer; v_used integer;
begin
  select effective_pcs into v_eff from public.capacity_slots where id = new.slot_id;
  select coalesce(sum(pecas), 0) into v_used from public.capacity_allocations where slot_id = new.slot_id;
  new.within_capacity := v_eff is not null and (v_used + new.pecas) <= v_eff;
  return new;
end $$;
drop trigger if exists trg_allocation_within on public.capacity_allocations;
create trigger trg_allocation_within before insert on public.capacity_allocations
  for each row execute function private.set_allocation_within_capacity();

create table if not exists public.poc_targets (
  indicator text primary key,
  comparator text not null check (comparator in ('>=', '<')),
  target_value numeric not null,
  unit text not null,
  descricao text not null
);
-- METAS FIXAS DO QUESTIONÁRIO — não alterar (R3).
insert into public.poc_targets (indicator, comparator, target_value, unit, descricao) values
  ('S1_HORAS_PLANEJAMENTO_SEMANA', '>=', 50,  '% redução', 'Redução do tempo de replanejamento do PCP (150 OFs/semana)'),
  ('S2_KM_POR_PARADA',             '>=', 12,  '% redução', 'Redução da distância total percorrida nas rotas de até 200 km'),
  ('S3_FILL_RATE',                 '>=', 95,  '%',         'OFs alocadas dentro da capacidade efetiva do terceiro'),
  ('S4_COBERTURA_CUSTO_KM',        '>=', 100, '%',         'Frota (4 veículos) com custo/km calculado'),
  ('S4_ADOCAO_APP',                '>=', 90,  '%',         'Adoção do app pelos 3 motoristas'),
  ('S4_TEMPO_REGISTRO_S',          '<',  30,  's',         'Tempo de registro de coleta/entrega')
on conflict (indicator) do nothing;

create table if not exists public.poc_baselines (            -- linha de base: ANTES de afirmar qualquer redução
  id uuid primary key default gen_random_uuid(),
  indicator text not null references public.poc_targets(indicator),
  baseline_value numeric not null check (baseline_value > 0),
  unit text not null,
  periodo_inicio date not null,
  periodo_fim date not null check (periodo_fim >= periodo_inicio),
  source text not null,
  note text,
  registered_by uuid references public.perfis_usuarios(id) default auth.uid(),
  registered_at timestamptz not null default now(),
  is_demo boolean not null default false
);

do $$
declare t text;
begin
  foreach t in array array['plan_changes','planning_time_logs','route_metrics','fuel_logs','vehicle_costs',
                           'capacity_allocations','poc_baselines'] loop
    execute format('drop trigger if exists trg_block_demo on public.%I', t);
    execute format('create trigger trg_block_demo before insert or update on public.%I
                    for each row execute function private.block_demo_in_production()', t);
  end loop;
  foreach t in array array['operational_parameters','plan_changes','planning_time_logs','route_metrics','fuel_logs',
                           'vehicle_costs','capacity_allocations','poc_targets','poc_baselines'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);   -- seed e jobs server-side
  end loop;
end $$;

-- Leitura por escopo
create policy params_read on public.operational_parameters for select to authenticated using (true);
create policy plan_changes_read on public.plan_changes for select to authenticated
  using (private.has_any_scope(array['mps_full','gestao']));
create policy planning_logs_read on public.planning_time_logs for select to authenticated
  using (private.has_capability('ver_auditoria') or user_id = auth.uid());
create policy route_metrics_read on public.route_metrics for select to authenticated
  using (private.has_any_scope(array['fms','tms_full','gestao']) or private.can_read_route(roteiro_id));
create policy fuel_logs_read on public.fuel_logs for select to authenticated using (private.has_any_scope(array['fms','gestao']));
create policy vehicle_costs_read on public.vehicle_costs for select to authenticated using (private.has_any_scope(array['fms','gestao']));
create policy allocations_read on public.capacity_allocations for select to authenticated
  using (private.has_any_scope(array['vmi_full','mps_full','gestao']));
create policy poc_targets_read on public.poc_targets for select to authenticated using (private.has_any_scope(array['roi','gestao']));
create policy poc_baselines_read on public.poc_baselines for select to authenticated using (private.has_any_scope(array['roi','gestao']));

-- Escrita (direta, sem DELETE): planejamento = admin/distribuidor/auxiliar; baseline e parâmetros = admin/distribuidor.
grant insert, update on public.plan_changes, public.planning_time_logs, public.fuel_logs, public.vehicle_costs to authenticated;
create policy plan_changes_write on public.plan_changes for all to authenticated
  using (private.has_capability('editar_planejamento')) with check (private.has_capability('editar_planejamento'));
create policy planning_logs_write on public.planning_time_logs for all to authenticated
  using (private.has_capability('editar_planejamento') and user_id = auth.uid())
  with check (private.has_capability('editar_planejamento') and user_id = auth.uid());
create policy fuel_logs_write on public.fuel_logs for all to authenticated
  using (private.has_capability('editar_planejamento')) with check (private.has_capability('editar_planejamento'));
create policy vehicle_costs_write on public.vehicle_costs for all to authenticated
  using (private.has_capability('editar_planejamento')) with check (private.has_capability('editar_planejamento'));
grant insert, update on public.poc_baselines, public.operational_parameters to authenticated;
create policy poc_baselines_write on public.poc_baselines for all to authenticated
  using (private.has_capability('admin_sistema') or private.has_capability('aprovar_propostas'))
  with check (private.has_capability('admin_sistema') or private.has_capability('aprovar_propostas'));
create policy params_write on public.operational_parameters for all to authenticated
  using (private.has_capability('admin_sistema') or private.has_capability('aprovar_propostas'))
  with check (private.has_capability('admin_sistema') or private.has_capability('aprovar_propostas'));
