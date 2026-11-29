-- ILOG | TEXFAN — schema base versionado
-- Executar via migration; não colar como script único repetidamente.
create extension if not exists pgcrypto;

create type public.user_role as enum ('gestor_admin','distribuidor','pcp_consulta','motorista','inspetora');
create type public.event_status as enum ('pending','sending','confirmed','conflict','failed','dead_letter');
create type public.stop_status as enum ('planned','assigned','en_route','arrived','delivered','collected','inspected','exception','closed');
create type public.movement_type as enum ('delivery','pickup','both');

create table if not exists public.perfis_usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text not null unique,
  papel public.user_role not null default 'pcp_consulta',
  unidade text not null default 'gaspar',
  ativo boolean not null default true,
  inspetora boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.veiculos (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique,
  modelo text not null,
  reserva boolean not null default false,
  capacidade_m3 numeric(8,2) not null check (capacidade_m3 > 0),
  capacidade_kg numeric(10,2) not null check (capacidade_kg > 0),
  custo_km_estimado numeric(10,2),
  ativo boolean not null default true
);

create table if not exists public.entidades_terceiras (
  id uuid primary key default gen_random_uuid(),
  sisplan_entity_id text not null unique,
  razao_social text not null,
  cnpj text,
  cidade text not null,
  uf char(2) not null default 'SC',
  endereco text,
  rota_macro text,
  mei boolean not null default false,
  servicos text[] not null default '{}',
  maquinas jsonb not null default '[]',
  colaboradores integer,
  especialidades text[] not null default '{}',
  restricoes jsonb not null default '{}',
  calendario jsonb not null default '{}',
  source_updated_at timestamptz,
  source_hash text not null,
  ativo boolean not null default true
);

create table if not exists public.janelas_liberacao (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  regiao text not null,
  hora_liberacao time not null,
  hora_saida time not null,
  raio_max_km integer not null default 200,
  ativo boolean not null default true
);

create table if not exists public.ordens_fabricacao (
  id uuid primary key default gen_random_uuid(),
  sisplan_record_id text not null unique,
  numero_of text not null,
  referencia_produto text,
  servico text not null,
  entidade_id uuid,
  quantidade_pecas integer not null default 0 check (quantidade_pecas >= 0),
  volume_m3 numeric(10,3) not null default 0 check (volume_m3 >= 0),
  peso_kg numeric(10,3) not null default 0 check (peso_kg >= 0),
  source_updated_at timestamptz,
  source_hash text not null,
  status text not null default 'aguardando_mrp',
  created_at timestamptz not null default now()
);

create table if not exists public.capacity_slots (
  id uuid primary key default gen_random_uuid(),
  entidade_id uuid not null,
  effective_date date not null,
  turno text not null,
  servico text not null,
  produto text,
  complexidade text,
  nominal_pcs integer not null default 0,
  effective_pcs integer not null default 0,
  committed_pcs integer not null default 0,
  created_at timestamptz not null default now(),
  unique(entidade_id,effective_date,turno,servico,produto,complexidade)
);

create table if not exists public.roteiros_diarios (
  id uuid primary key default gen_random_uuid(),
  data_roteiro date not null,
  veiculo_id uuid not null references public.veiculos(id),
  motorista_id uuid references public.perfis_usuarios(id),
  janela text not null,
  rota_macro text not null,
  version integer not null default 1,
  status text not null default 'planned',
  approved_by uuid references public.perfis_usuarios(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.route_stops (
  id uuid primary key default gen_random_uuid(),
  roteiro_id uuid not null references public.roteiros_diarios(id) on delete cascade,
  entidade_id uuid not null,
  ordem_parada integer not null,
  status public.stop_status not null default 'planned',
  latitude numeric(10,7),
  longitude numeric(10,7),
  checkin_at timestamptz,
  checkout_at timestamptz,
  observacao text,
  inspecao_ok boolean,
  version integer not null default 1,
  unique(roteiro_id,ordem_parada)
);

create table if not exists public.movements (
  id uuid primary key default gen_random_uuid(),
  stop_id uuid not null references public.route_stops(id) on delete cascade,
  of_id uuid not null references public.ordens_fabricacao(id),
  tipo public.movement_type not null,
  quantidade_pecas integer not null default 0,
  volume_m3 numeric(10,3) not null default 0,
  peso_kg numeric(10,3) not null default 0,
  divergencia_motivo text
);

create table if not exists public.operational_events (
  id uuid primary key default gen_random_uuid(),
  client_event_id uuid not null unique,
  actor_id uuid not null references public.perfis_usuarios(id),
  device_id text not null,
  entity_type text not null,
  entity_id uuid not null,
  event_type text not null,
  event_status public.event_status not null default 'pending',
  payload jsonb not null,
  base_version integer,
  attempt_count integer not null default 0,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  synced_at timestamptz,
  error_code text,
  error_message text
);

create table if not exists public.integration_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'sisplan',
  cursor_value text,
  batch_size integer not null default 0,
  records_read integer not null default 0,
  status text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  error_message text
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.perfis_usuarios(id),
  action text not null,
  table_name text,
  record_id uuid,
  before_data jsonb,
  after_data jsonb,
  filters jsonb,
  contains_personal_data boolean not null default false,
  request_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_routes_driver_date on public.roteiros_diarios(motorista_id,data_roteiro);
create index if not exists idx_stops_route on public.route_stops(roteiro_id,ordem_parada);
create index if not exists idx_stops_status on public.route_stops(status);
create index if not exists idx_movements_of on public.movements(of_id);
create index if not exists idx_of_status_date on public.ordens_fabricacao(status,source_updated_at);
create index if not exists idx_events_actor_status on public.operational_events(actor_id,event_status,recorded_at);
create index if not exists idx_events_entity on public.operational_events(entity_type,entity_id,occurred_at);
create index if not exists idx_capacity_entity_date on public.capacity_slots(entidade_id,effective_date,servico);
create index if not exists idx_audit_actor_created on public.audit_logs(actor_id,created_at);
