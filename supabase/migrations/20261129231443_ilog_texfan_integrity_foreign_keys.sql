-- Integridade referencial aplicada no projeto Supabase ILOG.TEXFAN.
alter table public.ordens_fabricacao add constraint ordens_fabricacao_entidade_fk foreign key (entidade_id) references public.entidades_terceiras(id);
alter table public.capacity_slots add constraint capacity_slots_entidade_fk foreign key (entidade_id) references public.entidades_terceiras(id);
alter table public.route_stops add constraint route_stops_entidade_fk foreign key (entidade_id) references public.entidades_terceiras(id);
create index if not exists idx_of_entity on public.ordens_fabricacao(entidade_id);
create index if not exists idx_stops_entity on public.route_stops(entidade_id);
