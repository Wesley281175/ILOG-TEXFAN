do $$ begin
  if not exists (select 1 from pg_type where typname = 'proposal_status' and typnamespace = 'public'::regnamespace) then
    create type public.proposal_status as enum ('rascunho','enviada','rejeitada','efetivada','cancelada','desatualizada');
  end if;
end $$;

create table if not exists public.route_change_proposals (
  id uuid primary key default gen_random_uuid(),
  roteiro_id uuid not null references public.roteiros_diarios(id),
  base_version integer not null,
  status public.proposal_status not null default 'rascunho',
  titulo text not null check (length(titulo) between 3 and 140),
  justificativa text,
  created_by uuid not null references public.perfis_usuarios(id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.perfis_usuarios(id),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  decided_by uuid references public.perfis_usuarios(id),
  decided_at timestamptz,
  decision_note text,
  applied_at timestamptz,
  is_demo boolean not null default false,
  constraint proposal_decision_consistent
    check ((status in ('rejeitada','efetivada')) = (decided_by is not null and decided_at is not null)),
  constraint proposal_applied_consistent check ((status = 'efetivada') = (applied_at is not null))
);
create table if not exists public.route_change_proposal_items (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.route_change_proposals(id) on delete cascade,
  op text not null check (op in ('reordenar_parada','trocar_veiculo','trocar_motorista','alterar_janela')),
  stop_id uuid references public.route_stops(id),
  payload jsonb not null default '{}',
  position integer not null default 0
);
create table if not exists public.route_change_proposal_history (
  id bigint generated always as identity primary key,
  proposal_id uuid not null references public.route_change_proposals(id),
  at timestamptz not null default now(),
  actor_id uuid references public.perfis_usuarios(id),
  action text not null,
  from_status public.proposal_status,
  to_status public.proposal_status,
  snapshot jsonb
);

create or replace function private.deny_mutation() returns trigger language plpgsql as $$
begin raise exception 'append_only_table' using errcode = '42501'; end $$;
drop trigger if exists trg_history_append_only on public.route_change_proposal_history;
create trigger trg_history_append_only before update or delete on public.route_change_proposal_history
  for each row execute function private.deny_mutation();
drop trigger if exists trg_block_demo on public.route_change_proposals;
create trigger trg_block_demo before insert or update on public.route_change_proposals
  for each row execute function private.block_demo_in_production();

alter table public.route_change_proposals enable row level security;
alter table public.route_change_proposal_items enable row level security;
alter table public.route_change_proposal_history enable row level security;
revoke all on public.route_change_proposals, public.route_change_proposal_items,
  public.route_change_proposal_history from public, anon, authenticated;
grant select on public.route_change_proposals, public.route_change_proposal_items,
  public.route_change_proposal_history to authenticated;

create policy proposals_read on public.route_change_proposals for select to authenticated
  using (private.has_capability('editar_propostas') or private.has_capability('ver_auditoria'));
create policy proposal_items_read on public.route_change_proposal_items for select to authenticated
  using (private.has_capability('editar_propostas') or private.has_capability('ver_auditoria'));
create policy proposal_history_read on public.route_change_proposal_history for select to authenticated
  using (private.has_capability('editar_propostas') or private.has_capability('ver_auditoria'));

-- ---------- RPCs ----------
create or replace function public.create_route_change_proposal(
  p_roteiro_id uuid, p_titulo text, p_justificativa text, p_items jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_ver integer; v_id uuid; v_item jsonb; v_pos integer := 0;
begin
  if not private.has_capability('editar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  select version into v_ver from public.roteiros_diarios where id = p_roteiro_id;
  if v_ver is null then raise exception 'route_not_found' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items_required' using errcode = '22023'; end if;
  insert into public.route_change_proposals (roteiro_id, base_version, titulo, justificativa, created_by, updated_by)
  values (p_roteiro_id, v_ver, p_titulo, p_justificativa, v_uid, v_uid) returning id into v_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.route_change_proposal_items (proposal_id, op, stop_id, payload, position)
    values (v_id, v_item->>'op', nullif(v_item->>'stop_id', '')::uuid, coalesce(v_item->'payload', '{}'::jsonb), v_pos);
    v_pos := v_pos + 1;
  end loop;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, to_status, snapshot)
  values (v_id, v_uid, 'criada', 'rascunho', p_items);
  perform private.write_audit('proposal_created', 'route_change_proposals', v_id::text,
                              jsonb_build_object('roteiro_id', p_roteiro_id));
  return v_id;
end $$;

create or replace function public.update_route_change_proposal(
  p_id uuid, p_titulo text, p_justificativa text, p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_p public.route_change_proposals%rowtype; v_ver integer; v_item jsonb; v_pos integer := 0;
begin
  if not private.has_capability('editar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_p from public.route_change_proposals where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_p.status not in ('rascunho', 'desatualizada') then raise exception 'invalid_status' using errcode = '22023'; end if;
  select version into v_ver from public.roteiros_diarios where id = v_p.roteiro_id;
  delete from public.route_change_proposal_items where proposal_id = p_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.route_change_proposal_items (proposal_id, op, stop_id, payload, position)
    values (p_id, v_item->>'op', nullif(v_item->>'stop_id', '')::uuid, coalesce(v_item->'payload', '{}'::jsonb), v_pos);
    v_pos := v_pos + 1;
  end loop;
  update public.route_change_proposals
     set titulo = p_titulo, justificativa = p_justificativa, base_version = v_ver,
         status = 'rascunho', updated_by = auth.uid(), updated_at = now()
   where id = p_id;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status, snapshot)
  values (p_id, auth.uid(), 'editada', v_p.status, 'rascunho', p_items);
end $$;

create or replace function public.submit_route_change_proposal(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_p public.route_change_proposals%rowtype; v_ver integer;
begin
  if not private.has_capability('editar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_p from public.route_change_proposals where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_p.status <> 'rascunho' then raise exception 'invalid_status' using errcode = '22023'; end if;
  select version into v_ver from public.roteiros_diarios where id = v_p.roteiro_id;
  if v_ver <> v_p.base_version then
    update public.route_change_proposals set status = 'desatualizada', updated_at = now() where id = p_id;
    insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
    values (p_id, auth.uid(), 'desatualizada', 'rascunho', 'desatualizada');
    return 'desatualizada';
  end if;
  update public.route_change_proposals set status = 'enviada', submitted_at = now(), updated_at = now() where id = p_id;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
  values (p_id, auth.uid(), 'enviada', 'rascunho', 'enviada');
  return 'enviada';
end $$;

create or replace function public.cancel_route_change_proposal(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_p public.route_change_proposals%rowtype;
begin
  if not private.has_capability('editar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_p from public.route_change_proposals where id = p_id for update;
  if not found or v_p.status not in ('rascunho', 'enviada', 'desatualizada') then
    raise exception 'invalid_status' using errcode = '22023'; end if;
  update public.route_change_proposals set status = 'cancelada', updated_at = now() where id = p_id;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
  values (p_id, auth.uid(), 'cancelada', v_p.status, 'cancelada');
end $$;

-- DECISÃO FINAL: somente `aprovar_propostas` (distribuidor). Aprovar = validar versão + efetivar, atomicamente.
create or replace function public.decide_route_change_proposal(p_id uuid, p_decisao text, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_p public.route_change_proposals%rowtype;
        v_r public.roteiros_diarios%rowtype; v_item record;
begin
  if not private.has_capability('aprovar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_decisao not in ('aprovar', 'rejeitar') then raise exception 'invalid_decision' using errcode = '22023'; end if;
  select * into v_p from public.route_change_proposals where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_p.status <> 'enviada' then raise exception 'invalid_status' using errcode = '22023'; end if;

  if p_decisao = 'rejeitar' then
    if p_nota is null or length(btrim(p_nota)) < 5 then raise exception 'note_required' using errcode = '22023'; end if;
    update public.route_change_proposals
       set status = 'rejeitada', decided_by = v_uid, decided_at = now(), decision_note = p_nota, updated_at = now()
     where id = p_id;
    insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
    values (p_id, v_uid, 'rejeitada', 'enviada', 'rejeitada');
    perform private.write_audit('proposal_rejected', 'route_change_proposals', p_id::text, '{}'::jsonb);
    return jsonb_build_object('status', 'rejeitada');
  end if;

  select * into v_r from public.roteiros_diarios where id = v_p.roteiro_id for update;
  if v_r.version <> v_p.base_version then
    update public.route_change_proposals set status = 'desatualizada', updated_at = now() where id = p_id;
    insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
    values (p_id, v_uid, 'desatualizada', 'enviada', 'desatualizada');
    return jsonb_build_object('status', 'desatualizada', 'server_version', v_r.version);
  end if;
  -- Schema real: a rota do evento é representada por entity_type/entity_id.
  if exists (select 1 from public.operational_events e
               where e.entity_type = 'route' and e.entity_id = v_r.id and e.event_type = 'start_route') then
    raise exception 'route_already_started' using errcode = '22023'; end if;

  -- Reordenação em duas fases (evita colisão de unicidade em ordem_parada).
  update public.route_stops s set ordem_parada = s.ordem_parada + 100000
   where s.roteiro_id = v_r.id and s.id in (select i.stop_id from public.route_change_proposal_items i
                                             where i.proposal_id = p_id and i.op = 'reordenar_parada');
  for v_item in select * from public.route_change_proposal_items where proposal_id = p_id order by position loop
    if v_item.op = 'reordenar_parada' then
      update public.route_stops set ordem_parada = (v_item.payload->>'ordem_parada')::integer
       where id = v_item.stop_id and roteiro_id = v_r.id;
      if not found then raise exception 'stop_not_in_route' using errcode = '22023'; end if;
    elsif v_item.op = 'trocar_veiculo' then
      update public.roteiros_diarios set veiculo_id = (v_item.payload->>'veiculo_id')::uuid where id = v_r.id;
    elsif v_item.op = 'trocar_motorista' then
      update public.roteiros_diarios set motorista_id = (v_item.payload->>'motorista_id')::uuid where id = v_r.id;
    elsif v_item.op = 'alterar_janela' then
      update public.roteiros_diarios set janela = v_item.payload->>'janela' where id = v_r.id;
    end if;
  end loop;
  update public.roteiros_diarios set version = version + 1 where id = v_r.id;
  update public.route_change_proposals
     set status = 'efetivada', decided_by = v_uid, decided_at = now(), applied_at = now(),
         decision_note = p_nota, updated_at = now()
   where id = p_id;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status, snapshot)
  values (p_id, v_uid, 'efetivada', 'enviada', 'efetivada', jsonb_build_object('nova_versao', v_r.version + 1));
  perform private.write_audit('proposal_applied', 'route_change_proposals', p_id::text,
                              jsonb_build_object('roteiro_id', v_r.id, 'nova_versao', v_r.version + 1));
  return jsonb_build_object('status', 'efetivada', 'nova_versao', v_r.version + 1);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.create_route_change_proposal(uuid,text,text,jsonb)',
    'public.update_route_change_proposal(uuid,text,text,jsonb)',
    'public.submit_route_change_proposal(uuid)',
    'public.cancel_route_change_proposal(uuid)',
    'public.decide_route_change_proposal(uuid,text,text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
