do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
            where schemaname = 'public'
              and tablename in ('roteiros_diarios', 'route_stops', 'movements')
              and (cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE') or policyname = 'Gestores podem ver roteiros')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

drop policy if exists route_read_scoped on public.roteiros_diarios;
create policy route_read_scoped on public.roteiros_diarios for select to authenticated
  using (private.can_read_route(id));
drop policy if exists route_stops_read_scoped on public.route_stops;
create policy route_stops_read_scoped on public.route_stops for select to authenticated
  using (private.can_read_route(roteiro_id));
drop policy if exists movements_read_scoped on public.movements;
create policy movements_read_scoped on public.movements for select to authenticated
  using (exists (select 1 from public.route_stops s
                  where s.id = movements.stop_id and private.can_read_route(s.roteiro_id)));

revoke insert, update, delete, truncate, references, trigger
  on public.roteiros_diarios, public.route_stops, public.movements from public, anon, authenticated;
grant select on public.roteiros_diarios, public.route_stops, public.movements to authenticated;

alter table public.roteiros_diarios add column if not exists version integer not null default 1;
