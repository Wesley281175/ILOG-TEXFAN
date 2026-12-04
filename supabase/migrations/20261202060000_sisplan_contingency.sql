-- Prepared locally from Guia v3; adapted to ordens_fabricacao.status. Not applied.
create table if not exists public.sisplan_contingency_state (
  id boolean primary key default true check (id),
  active boolean not null default false,
  reason text,
  activated_by uuid references public.perfis_usuarios(id),
  activated_at timestamptz,
  deactivated_by uuid references public.perfis_usuarios(id),
  deactivated_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.sisplan_contingency_state (id) values (true) on conflict do nothing;

create table if not exists public.sisplan_contingency_history (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.perfis_usuarios(id),
  action text not null check (action in ('ativada', 'encerrada')),
  reason text
);
create table if not exists public.contingency_imports (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('OF', 'ENTIDADE')),
  file_name text not null,
  file_sha256 text not null,
  file_size_bytes integer not null check (file_size_bytes <= 5242880),
  template_version text not null,
  rows_total integer not null default 0,
  rows_valid integer not null default 0,
  rows_rejected integer not null default 0,
  status text not null default 'validado' check (status in ('validado', 'rejeitado', 'promovido', 'falhou')),
  errors_summary jsonb not null default '[]',
  imported_by uuid not null references public.perfis_usuarios(id),
  imported_at timestamptz not null default now(),
  promoted_by uuid references public.perfis_usuarios(id),
  promoted_at timestamptz,
  unique (source_type, file_sha256)
);
create table if not exists public.contingency_import_rows (
  import_id uuid not null references public.contingency_imports(id) on delete cascade,
  row_no integer not null,
  external_id text,
  normalized_data jsonb not null,
  row_hash text not null,
  errors jsonb not null default '[]',
  primary key (import_id, row_no)
);

-- Fórmulas de planilha não são dados de negócio: a linha fica inválida para o
-- pipeline de importação e jamais pode ser promovida para as tabelas operacionais.
create or replace function private.contingency_has_formula(p_value jsonb) returns boolean
language sql immutable as $$
  select p_value::text ~ '"[=+@-][^"\n]*"'
$$;

create or replace function private.reject_contingency_formula() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.contingency_has_formula(new.normalized_data) then
    raise exception 'formula_not_allowed' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists trg_reject_contingency_formula on public.contingency_import_rows;
create trigger trg_reject_contingency_formula
  before insert or update of normalized_data on public.contingency_import_rows
  for each row execute function private.reject_contingency_formula();

alter table public.sisplan_contingency_state enable row level security;
alter table public.sisplan_contingency_history enable row level security;
alter table public.contingency_imports enable row level security;
alter table public.contingency_import_rows enable row level security;
revoke all on public.sisplan_contingency_state, public.sisplan_contingency_history,
  public.contingency_imports, public.contingency_import_rows from public, anon, authenticated;
grant select on public.sisplan_contingency_state to authenticated;     -- todos veem o STATUS (selo/banner)
grant select on public.sisplan_contingency_history, public.contingency_imports,
  public.contingency_import_rows to authenticated;                     -- detalhes só admin (policy)
grant select, insert, update on public.contingency_imports, public.contingency_import_rows to service_role;

create policy contingency_state_read on public.sisplan_contingency_state for select to authenticated using (true);
create policy contingency_history_read on public.sisplan_contingency_history for select to authenticated
  using (private.has_capability('admin_sistema'));
create policy contingency_imports_read on public.contingency_imports for select to authenticated
  using (private.has_capability('admin_sistema'));
create policy contingency_rows_read on public.contingency_import_rows for select to authenticated
  using (private.has_capability('admin_sistema'));

create or replace function public.set_contingency_state(p_active boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if not private.has_capability('admin_sistema') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_active and (p_reason is null or length(btrim(p_reason)) < 10) then
    raise exception 'reason_required' using errcode = '22023'; end if;
  update public.sisplan_contingency_state
     set active = p_active,
         reason = case when p_active then p_reason else reason end,
         activated_by = case when p_active then v_uid else activated_by end,
         activated_at = case when p_active then now() else activated_at end,
         deactivated_by = case when p_active then null else v_uid end,
         deactivated_at = case when p_active then null else now() end,
         updated_at = now()
   where id;
  insert into public.sisplan_contingency_history (actor_id, action, reason)
  values (v_uid, case when p_active then 'ativada' else 'encerrada' end, p_reason);
  perform private.write_audit(case when p_active then 'contingency_on' else 'contingency_off' end,
                              'sisplan_contingency_state', 'singleton', jsonb_build_object('reason', p_reason));
  return jsonb_build_object('active', p_active);
end $$;

-- Promove arquivo 100% válido para as tabelas operacionais com data_origin='contingencia'.
-- NUNCA sobrescreve linhas de origem 'sisplan_api' e NUNCA sobrescreve parâmetros locais (servicos, maquinas, calendario...).
create or replace function public.promote_contingency_import(p_import_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_imp public.contingency_imports%rowtype; v_n integer := 0;
begin
  if not private.has_capability('admin_sistema') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not (select active from public.sisplan_contingency_state where id) then
    raise exception 'contingency_not_active' using errcode = '22023'; end if;
  select * into v_imp from public.contingency_imports where id = p_import_id for update;
  if not found or v_imp.status <> 'validado' or v_imp.rows_rejected > 0 then
    raise exception 'import_not_promotable' using errcode = '22023'; end if;

  if v_imp.source_type = 'ENTIDADE' then
    -- Schema real: servicos é text[]; o payload de importação chega como JSON.
    insert into public.entidades_terceiras
      (sisplan_entity_id, razao_social, cnpj, cidade, uf, rota_macro, mei, servicos, colaboradores,
       ativo, data_origin, source_updated_at, source_hash)
    select r.external_id, r.normalized_data->>'razao_social', nullif(r.normalized_data->>'cnpj', ''),
           r.normalized_data->>'cidade', r.normalized_data->>'uf', nullif(r.normalized_data->>'rota_macro', ''),
           coalesce((r.normalized_data->>'mei')::boolean, false),
           coalesce(array(select jsonb_array_elements_text(coalesce(r.normalized_data->'servicos', '[]'::jsonb))), '{}'),
           nullif(r.normalized_data->>'colaboradores', '')::integer,
           true, 'contingencia', now(), r.row_hash
      from public.contingency_import_rows r where r.import_id = p_import_id
    on conflict (data_origin, sisplan_entity_id) do update
       set razao_social = excluded.razao_social, cnpj = excluded.cnpj, cidade = excluded.cidade, uf = excluded.uf,
           source_updated_at = excluded.source_updated_at, source_hash = excluded.source_hash;
  else
    if exists (select 1 from public.contingency_import_rows r
                where r.import_id = p_import_id
                  and not exists (select 1 from public.entidades_terceiras e
                                   where e.sisplan_entity_id = r.normalized_data->>'entidade')) then
      raise exception 'entity_reference_missing' using errcode = '22023'; end if;
    insert into public.ordens_fabricacao
      (sisplan_record_id, numero_of, referencia_produto, servico, entidade_id, quantidade_pecas,
       prazo_entrega, status, data_origin, source_updated_at, source_hash)
    select r.external_id, r.normalized_data->>'numero_of', r.normalized_data->>'referencia_produto',
           r.normalized_data->>'servico',
           (select e.id from public.entidades_terceiras e where e.sisplan_entity_id = r.normalized_data->>'entidade'
             order by (e.data_origin = 'sisplan_api') desc limit 1),
           (r.normalized_data->>'quantidade_pecas')::integer,
           nullif(r.normalized_data->>'prazo_entrega', '')::date,
           coalesce(nullif(r.normalized_data->>'status', ''), 'aguardando_mrp'),
           'contingencia', now(), r.row_hash
      from public.contingency_import_rows r where r.import_id = p_import_id
    on conflict (data_origin, sisplan_record_id) do update
       set numero_of = excluded.numero_of, referencia_produto = excluded.referencia_produto,
           servico = excluded.servico, entidade_id = excluded.entidade_id,
           quantidade_pecas = excluded.quantidade_pecas, prazo_entrega = excluded.prazo_entrega,
           status = excluded.status, source_updated_at = excluded.source_updated_at,
           source_hash = excluded.source_hash;
  end if;
  get diagnostics v_n = row_count;
  update public.contingency_imports set status = 'promovido', promoted_by = auth.uid(), promoted_at = now()
   where id = p_import_id;
  perform private.write_audit('contingency_import_promoted', 'contingency_imports', p_import_id::text,
                              jsonb_build_object('rows', v_n, 'source_type', v_imp.source_type));
  return jsonb_build_object('status', 'promovido', 'rows', v_n);
end $$;

-- Reconciliação contingência × API (visível só ao admin). Nada é mesclado automaticamente.
create or replace view public.vw_contingency_reconciliation with (security_invoker = true) as
select * from (
  select 'OF'::text as tipo, coalesce(a.sisplan_record_id, c.sisplan_record_id) as external_id,
         a.id is not null as na_api, c.id is not null as na_contingencia,
         (a.source_hash is distinct from c.source_hash) as conteudo_a_verificar
    from (select * from public.ordens_fabricacao where data_origin = 'sisplan_api') a
    full join (select * from public.ordens_fabricacao where data_origin = 'contingencia') c
      on a.sisplan_record_id = c.sisplan_record_id
  union all
  select 'ENTIDADE', coalesce(a.sisplan_entity_id, c.sisplan_entity_id),
         a.id is not null, c.id is not null, (a.source_hash is distinct from c.source_hash)
    from (select * from public.entidades_terceiras where data_origin = 'sisplan_api') a
    full join (select * from public.entidades_terceiras where data_origin = 'contingencia') c
      on a.sisplan_entity_id = c.sisplan_entity_id
) x where private.has_capability('admin_sistema');

revoke all on function public.set_contingency_state(boolean, text), public.promote_contingency_import(uuid)
  from public, anon;
grant execute on function public.set_contingency_state(boolean, text), public.promote_contingency_import(uuid)
  to authenticated;
revoke all on public.vw_contingency_reconciliation from public, anon;
grant select on public.vw_contingency_reconciliation to authenticated;
