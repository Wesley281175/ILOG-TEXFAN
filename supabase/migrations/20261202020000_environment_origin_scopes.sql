do $$ begin
  if not exists (select 1 from pg_type where typname = 'data_origin' and typnamespace = 'public'::regnamespace) then
    create type public.data_origin as enum ('sisplan_api', 'contingencia', 'demo');
  end if;
end $$;

grant usage on schema private to authenticated, service_role;

-- Ambiente: linha única. SEM linha = production (padrão seguro). A linha é inserida
-- manualmente em cada projeto (ver seção 6.2), nunca por migration.
create table if not exists public.app_environment (
  id boolean primary key default true check (id),
  name text not null check (name in ('production', 'homologacao', 'demo')),
  project_ref text,
  set_at timestamptz not null default now()
);
alter table public.app_environment enable row level security;
revoke all on public.app_environment from public, anon, authenticated;
grant select on public.app_environment to authenticated;
drop policy if exists app_environment_read on public.app_environment;
create policy app_environment_read on public.app_environment for select to authenticated using (true);

create or replace function private.current_env() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select name from public.app_environment where id), 'production')
$$;

-- Trava genérica: bloqueia dado demo em produção (data_origin='demo' ou is_demo=true).
create or replace function private.block_demo_in_production() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new)->>'data_origin' = 'demo' or coalesce((to_jsonb(new)->>'is_demo')::boolean, false))
     and private.current_env() = 'production' then
    raise exception 'demo_data_not_allowed_in_production' using errcode = '42501';
  end if;
  return new;
end $$;

-- Origem do dado nas tabelas alimentadas pelo SISPLAN/contingência.
alter table public.ordens_fabricacao
  add column if not exists data_origin public.data_origin not null default 'sisplan_api',
  add column if not exists prazo_entrega date,
  add column if not exists data_inicio_programada date,
  add column if not exists data_fim_programada date,
  add column if not exists is_demo boolean not null default false;
alter table public.entidades_terceiras
  add column if not exists data_origin public.data_origin not null default 'sisplan_api',
  add column if not exists latitude numeric(9,6),
  add column if not exists longitude numeric(9,6),
  add column if not exists is_demo boolean not null default false;
alter table public.capacity_slots
  add column if not exists data_origin public.data_origin not null default 'sisplan_api';

drop trigger if exists trg_block_demo on public.ordens_fabricacao;
create trigger trg_block_demo before insert or update on public.ordens_fabricacao
  for each row execute function private.block_demo_in_production();
drop trigger if exists trg_block_demo on public.entidades_terceiras;
create trigger trg_block_demo before insert or update on public.entidades_terceiras
  for each row execute function private.block_demo_in_production();
drop trigger if exists trg_block_demo on public.capacity_slots;
create trigger trg_block_demo before insert or update on public.capacity_slots
  for each row execute function private.block_demo_in_production();

-- Chaves únicas passam a ser POR ORIGEM (API e contingência não colidem).
do $$
declare r record;
begin
  for r in
    select con.conname, con.conrelid::regclass as tbl
      from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
     where con.contype = 'u'
       and con.conrelid in ('public.ordens_fabricacao'::regclass, 'public.entidades_terceiras'::regclass)
       and a.attname in ('sisplan_record_id', 'sisplan_entity_id')
       and array_length(con.conkey, 1) = 1
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;
-- Se a 4.0 mostrar UNIQUE INDEX avulso (não constraint) nessas colunas, faça DROP INDEX aqui.
create unique index if not exists ordens_fabricacao_origin_record_uq
  on public.ordens_fabricacao (data_origin, sisplan_record_id);
create unique index if not exists entidades_terceiras_origin_entity_uq
  on public.entidades_terceiras (data_origin, sisplan_entity_id);

-- Staging SISPLAN: origem entra na chave.
do $$
begin
  if to_regclass('public.sisplan_import_records') is null then
    raise exception 'sisplan_staging_required' using errcode = '42P01';
  end if;
end $$;
alter table public.sisplan_import_records
  add column if not exists data_origin public.data_origin not null default 'sisplan_api';
alter table public.sisplan_import_records drop constraint if exists sisplan_import_records_pkey;
alter table public.sisplan_import_records add primary key (data_origin, source_type, external_id);

-- Escopos de consulta por perfil.
alter table public.perfis_usuarios add column if not exists escopos text[] not null default '{}';
alter table public.perfis_usuarios drop constraint if exists perfis_escopos_validos;
alter table public.perfis_usuarios add constraint perfis_escopos_validos check (
  escopos <@ array['gestao','roi','mps_t1','mps_full','vmi_t1','vmi_full','tms_t1','tms_full','fms','inspecao_global']::text[]);

-- Atributo legado `inspetora` vira escopo (deixa de ser autorização própria).
update public.perfis_usuarios
   set escopos = array_append(escopos, 'inspecao_global')
 where inspetora is true and not ('inspecao_global' = any (escopos));
