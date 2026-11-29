-- ILOG | TEXFAN — segurança preparada para ativação após contratação
-- Aplicar em homologação antes de produção. Não usar USING(true) em dados operacionais.

create schema if not exists private;

alter table public.perfis_usuarios enable row level security;
alter table public.veiculos enable row level security;
alter table public.ordens_fabricacao enable row level security;
alter table public.capacity_slots enable row level security;
alter table public.roteiros_diarios enable row level security;
alter table public.route_stops enable row level security;
alter table public.movements enable row level security;
alter table public.operational_events enable row level security;
alter table public.audit_logs enable row level security;

create or replace function private.current_profile()
returns table(user_id uuid, papel public.user_role, unidade text, ativo boolean, inspetora boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.papel, p.unidade, p.ativo, p.inspetora
  from public.perfis_usuarios p
  where p.id = (select auth.uid());
$$;

revoke all on function private.current_profile() from public;
grant execute on function private.current_profile() to authenticated;

create or replace function private.can_manage_routes()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from private.current_profile() p where p.ativo and p.papel in ('gestor_admin','distribuidor'));
$$;

create or replace function private.can_read_pcp()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from private.current_profile() p where p.ativo and p.papel in ('gestor_admin','distribuidor','pcp_consulta'));
$$;

create or replace function private.can_read_audit()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from private.current_profile() p where p.ativo and p.papel = 'gestor_admin');
$$;

create or replace function private.can_read_route(route_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(
    select 1 from public.roteiros_diarios r
    join private.current_profile() p on true
    where r.id = route_id and p.ativo and (
      p.papel in ('gestor_admin','distribuidor') or r.motorista_id = p.user_id or p.inspetora
    )
  );
$$;

-- Perfil: cada usuário lê o próprio perfil; gestor administra perfis via fluxo controlado.
drop policy if exists profile_self_read on public.perfis_usuarios;
create policy profile_self_read on public.perfis_usuarios for select to authenticated
using (id = (select auth.uid()) or private.can_read_audit());

-- Veículos e OFs não ficam públicos para qualquer autenticado.
drop policy if exists vehicles_read_scoped on public.veiculos;
create policy vehicles_read_scoped on public.veiculos for select to authenticated
using (exists(select 1 from private.current_profile() p where p.ativo and p.papel in ('gestor_admin','distribuidor','pcp_consulta')));

drop policy if exists ofs_read_scoped on public.ordens_fabricacao;
create policy ofs_read_scoped on public.ordens_fabricacao for select to authenticated
using (private.can_read_pcp() or exists(
  select 1 from public.roteiros_diarios r
  join public.route_stops s on s.roteiro_id = r.id
  join public.movements m on m.stop_id = s.id
  where m.of_id = ordens_fabricacao.id and private.can_read_route(r.id)
));

-- Roteiros: gestor/distribuidor veem todos; motorista/inspetora somente os atribuídos.
drop policy if exists route_read_scoped on public.roteiros_diarios;
create policy route_read_scoped on public.roteiros_diarios for select to authenticated
using (private.can_read_route(id));

drop policy if exists route_manage on public.roteiros_diarios;
create policy route_manage on public.roteiros_diarios for all to authenticated
using (private.can_manage_routes()) with check (private.can_manage_routes());

-- Paradas: leitura por escopo; alterações de campo somente via RPC.
drop policy if exists stops_read_scoped on public.route_stops;
create policy stops_read_scoped on public.route_stops for select to authenticated
using (private.can_read_route(roteiro_id));

revoke insert, update, delete on public.route_stops from authenticated;

create or replace function public.record_field_event(
  p_client_event_id uuid,
  p_device_id text,
  p_stop_id uuid,
  p_event_type text,
  p_payload jsonb,
  p_occurred_at timestamptz,
  p_base_version integer
) returns public.operational_events
language plpgsql security definer set search_path = ''
as $$
declare result public.operational_events;
begin
  if not exists(select 1 from public.route_stops s where s.id = p_stop_id and private.can_read_route(s.roteiro_id)) then
    raise exception 'not_allowed';
  end if;
  insert into public.operational_events(client_event_id,actor_id,device_id,entity_type,entity_id,event_type,event_status,payload,base_version,occurred_at)
  values(p_client_event_id,(select auth.uid()),p_device_id,'route_stop',p_stop_id,p_event_type,'confirmed',p_payload,p_base_version,p_occurred_at)
  on conflict(client_event_id) do update set event_status='confirmed', synced_at=now()
  returning * into result;
  return result;
end;
$$;

revoke all on function public.record_field_event(uuid,text,uuid,text,jsonb,timestamptz,integer) from public;
grant execute on function public.record_field_event(uuid,text,uuid,text,jsonb,timestamptz,integer) to authenticated;

-- Auditoria só pode ser lida pelo gestor; inserção deve ocorrer por triggers/RPC server-side.
drop policy if exists audit_manager_read on public.audit_logs;
create policy audit_manager_read on public.audit_logs for select to authenticated
using (private.can_read_audit());
revoke insert, update, delete on public.audit_logs from authenticated;
