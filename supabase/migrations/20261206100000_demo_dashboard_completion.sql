-- Complemento determinístico do ambiente demo para a apresentação offline.
-- Não cria usuários, não toca em SISPLAN e só considera linhas já marcadas como demo.

create or replace function public.rpc_mps_disponibilidade_pos_corte()
returns table (
  effective_date date,
  turno text,
  servico text,
  entidade_id uuid,
  entidade text,
  effective_pcs integer,
  committed_pcs integer,
  disponivel_pcs integer,
  data_origin public.data_origin
)
language sql stable security definer set search_path = '' as $$
  select c.effective_date, c.turno, c.servico, e.id, e.razao_social,
         c.effective_pcs, c.committed_pcs,
         greatest(c.effective_pcs - c.committed_pcs, 0), c.data_origin
    from public.capacity_slots c
    join public.entidades_terceiras e on e.id = c.entidade_id
   where c.effective_date >= current_date
     and private.has_any_scope(array['mps_full', 'gestao'])
   order by c.effective_date, c.turno, e.razao_social
   limit 100
$$;
revoke all on function public.rpc_mps_disponibilidade_pos_corte() from public, anon;
grant execute on function public.rpc_mps_disponibilidade_pos_corte() to authenticated;

-- A view de variação agrega apenas plan_changes; resetamos e recriamos somente o recorte demo.
delete from public.plan_changes where is_demo is true;
insert into public.plan_changes (id, plan_date, of_id, change_type, causa, detalhe, is_demo)
select gen_random_uuid(), current_date - (((g - 1) % 14)::integer), o.id,
       (array['reprogramacao','prioridade','quantidade','inclusao','cancelamento'])[((g - 1) % 5) + 1],
       (array['falha_mrp','atraso_material','prioridade','outros'])[((g - 1) % 4) + 1],
       'Registro sintético para demonstração offline; não representa alteração real.', true
  from generate_series(1, 48) g
  join lateral (
    select id from public.ordens_fabricacao
     where data_origin = 'demo'::public.data_origin
     order by numero_of limit 1 offset ((g - 1) % 48)
  ) o on true;

-- S1: duas semanas de planejamento demo, com baseline factual da PoC.
delete from public.planning_time_logs where is_demo is true;
insert into public.planning_time_logs (work_date, user_id, minutes, activity, note, is_demo)
select current_date - (((g - 1) * 7)::integer),
       (select id from public.perfis_usuarios order by created_at limit 1),
       360 + ((g % 4) * 30),
       case when g % 2 = 0 then 'programacao' else 'replanejamento' end,
       'Medição sintética de demonstração offline.', true
  from generate_series(1, 8) g;

insert into public.poc_baselines (indicator, baseline_value, unit, periodo_inicio, periodo_fim, source, note, is_demo)
values
 ('S1_HORAS_PLANEJAMENTO_SEMANA', 720, 'h', current_date - 56, current_date - 49, 'demo_sintetico', 'Baseline sintética para validação visual.', true),
 ('S2_KM_POR_PARADA', 18, 'km/parada', current_date - 56, current_date - 49, 'demo_sintetico', 'Baseline sintética para validação visual.', true)
on conflict do nothing;

-- S2/S4: uma medição por roteiro demo existente.
insert into public.route_metrics (roteiro_id, data_roteiro, veiculo_id, motorista_id, km_planejado, km_real, coletas, entregas, aderencia_pct, is_demo)
select r.id, r.data_roteiro, r.veiculo_id, r.motorista_id,
       96 + (row_number() over (order by r.id) * 4),
       84 + (row_number() over (order by r.id) * 4),
       2, 3, 88 + ((row_number() over (order by r.id)) % 9), true
  from public.roteiros_diarios r
  join public.veiculos v on v.id = r.veiculo_id
 where v.placa like 'DEM%'
on conflict (roteiro_id) do update set
  data_roteiro = excluded.data_roteiro, veiculo_id = excluded.veiculo_id,
  motorista_id = excluded.motorista_id, km_planejado = excluded.km_planejado,
  km_real = excluded.km_real, coletas = excluded.coletas, entregas = excluded.entregas,
  aderencia_pct = excluded.aderencia_pct, is_demo = true;

insert into public.fuel_logs (veiculo_id, fuel_date, odometro_km, litros, valor_total, is_demo)
select v.id, current_date - (g % 28), 10000 + g * 87, 35 + (g % 8), 220 + (g % 8) * 18, true
  from public.veiculos v cross join generate_series(1, 4) g
 where v.placa like 'DEM%'
   and not exists (select 1 from public.fuel_logs f where f.veiculo_id = v.id and f.fuel_date = current_date - (g % 28) and f.is_demo is true);

insert into public.vehicle_costs (veiculo_id, competencia, categoria, valor, descricao, is_demo)
select v.id, date_trunc('month', current_date)::date, c.categoria,
       case c.categoria when 'manutencao' then 480 else 1250 end,
       'Custo sintético de demonstração offline.', true
  from public.veiculos v
 cross join (values ('manutencao'::text), ('folha_rateada'::text)) c(categoria)
 where v.placa like 'DEM%'
on conflict (veiculo_id, competencia, categoria) do update set valor = excluded.valor, descricao = excluded.descricao, is_demo = true;

-- Os campos cadastrais usados pelos quadros também ficam preenchidos apenas para terceiros demo.
update public.entidades_terceiras e
   set latitude = -26.9 + ((row_number) * 0.01),
       longitude = -49.0 - ((row_number) * 0.01)
  from (select id, row_number() over (order by sisplan_entity_id) as row_number
          from public.entidades_terceiras where data_origin = 'demo'::public.data_origin) d
 where e.id = d.id and e.latitude is null;

update public.ordens_fabricacao o
   set data_inicio_programada = current_date + (((d.row_number - 1) % 10)::integer),
       data_fim_programada = current_date + (((d.row_number - 1) % 10)::integer) + 1,
       prazo_entrega = current_date + (((d.row_number - 1) % 21)::integer)
  from (select id, row_number() over (order by numero_of) as row_number
          from public.ordens_fabricacao where data_origin = 'demo'::public.data_origin) d
 where o.id = d.id and o.data_inicio_programada is null;
