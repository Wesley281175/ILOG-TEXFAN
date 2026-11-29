-- Hardening de RLS aplicado no projeto Supabase ILOG.TEXFAN.
alter table public.entidades_terceiras enable row level security;
alter table public.janelas_liberacao enable row level security;
alter table public.integration_runs enable row level security;

drop policy if exists entities_read_scoped on public.entidades_terceiras;
create policy entities_read_scoped on public.entidades_terceiras for select to authenticated
using (private.can_read_pcp() or exists(select 1 from public.roteiros_diarios r join public.route_stops s on s.roteiro_id = r.id where s.entidade_id = entidades_terceiras.id and private.can_read_route(r.id)));

drop policy if exists release_windows_read_scoped on public.janelas_liberacao;
create policy release_windows_read_scoped on public.janelas_liberacao for select to authenticated using (private.can_read_pcp());

drop policy if exists movements_read_scoped on public.movements;
create policy movements_read_scoped on public.movements for select to authenticated
using (exists(select 1 from public.route_stops s where s.id = movements.stop_id and private.can_read_route(s.roteiro_id)));
revoke insert, update, delete on public.movements from authenticated;

drop policy if exists events_read_scoped on public.operational_events;
create policy events_read_scoped on public.operational_events for select to authenticated using (actor_id = (select auth.uid()) or private.can_read_audit());
revoke insert, update, delete on public.operational_events from authenticated;

drop policy if exists integration_manager_read on public.integration_runs;
create policy integration_manager_read on public.integration_runs for select to authenticated using (private.can_read_audit());
revoke insert, update, delete on public.integration_runs from authenticated;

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
  if p_event_type not in ('arrived','checkin','checkout','delivered','collected','exception','inspected') then raise exception 'event_not_allowed'; end if;
  if not exists(select 1 from public.route_stops s where s.id = p_stop_id and private.can_read_route(s.roteiro_id)) then raise exception 'not_allowed'; end if;
  insert into public.operational_events(client_event_id,actor_id,device_id,entity_type,entity_id,event_type,event_status,payload,base_version,occurred_at)
  values(p_client_event_id,(select auth.uid()),p_device_id,'route_stop',p_stop_id,p_event_type,'confirmed',p_payload,p_base_version,p_occurred_at)
  on conflict(client_event_id) do update set event_status='confirmed', synced_at=now()
  returning * into result;
  return result;
end;
$$;
revoke all on function public.record_field_event(uuid,text,uuid,text,jsonb,timestamptz,integer) from public;
grant execute on function public.record_field_event(uuid,text,uuid,text,jsonb,timestamptz,integer) to authenticated;
