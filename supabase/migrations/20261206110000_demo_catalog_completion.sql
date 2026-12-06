-- Completa os contratos de catálogo usados na reunião offline.
-- Todas as fontes são filtradas para OFs/rotas/veículos demo; SISPLAN permanece intocado.

drop view if exists public.vw_fms_custo_veiculo cascade;
drop view if exists public.vw_fms_produtividade_km cascade;
drop view if exists public.vw_fms_scorecard cascade;
drop view if exists public.vw_vmi_movimentos cascade;
drop view if exists public.vw_vmi_producao_terceirizada cascade;
drop view if exists public.vw_mps_gantt cascade;

create or replace view public.vw_mps_gantt with (security_invoker = true) as
select o.id as of_id, o.numero_of,
       e.id as celula_id, e.razao_social as celula,
       coalesce(e.rota_macro, 'celula_demo') as rota_macro,
       o.data_inicio_programada as inicio,
       o.data_fim_programada as fim,
       o.prazo_entrega, o.status, o.quantidade_pecas, o.data_origin
  from public.ordens_fabricacao o
  join public.entidades_terceiras e on e.id = o.entidade_id
 where o.data_origin = 'demo'::public.data_origin
   and e.data_origin = 'demo'::public.data_origin
   and o.data_inicio_programada is not null
   and o.data_fim_programada is not null;

create or replace view public.vw_vmi_producao_terceirizada with (security_invoker = true) as
select o.id as of_id, o.numero_of,
       e.razao_social as entidade, e.cidade, o.servico,
       o.quantidade_pecas, o.prazo_entrega, o.status,
       case o.servico when 'costura' then 2.5 when 'beneficiamento' then 4.0 else 3.0 end::numeric as tempo_medio_execucao,
       o.data_origin
  from public.ordens_fabricacao o
  join public.entidades_terceiras e on e.id = o.entidade_id
 where o.data_origin = 'demo'::public.data_origin
   and e.data_origin = 'demo'::public.data_origin;

create or replace view public.vw_vmi_movimentos with (security_invoker = true) as
select m.id as movement_id,
       case m.tipo::text when 'delivery' then 'entrega' when 'pickup' then 'coleta' else 'coleta_entrega' end as movement_type,
       m.quantidade_pecas as quantity_pieces,
       s.status::text as status,
       coalesce(r.created_at, now()) as created_at,
       o.numero_of, o.data_origin,
       e.razao_social as entidade, e.cidade
  from public.movements m
  join public.route_stops s on s.id = m.stop_id
  join public.roteiros_diarios r on r.id = s.roteiro_id
  join public.ordens_fabricacao o on o.id = m.of_id
  left join public.entidades_terceiras e on e.id = s.entidade_id
 where o.data_origin = 'demo'::public.data_origin;

create or replace view public.vw_fms_custo_veiculo with (security_invoker = true) as
with chaves as (
  select f.veiculo_id, date_trunc('month', f.fuel_date)::date as competencia
    from public.fuel_logs f where f.is_demo is true
  union
  select c.veiculo_id, c.competencia from public.vehicle_costs c where c.is_demo is true
  union
  select m.veiculo_id, date_trunc('month', m.data_roteiro)::date
    from public.route_metrics m where m.is_demo is true and m.veiculo_id is not null
), comb as (
  select f.veiculo_id, date_trunc('month', f.fuel_date)::date as competencia,
         sum(f.valor_total) as combustivel
    from public.fuel_logs f where f.is_demo is true group by 1, 2
), oc as (
  select c.veiculo_id, c.competencia,
         sum(c.valor) filter (where c.categoria = 'manutencao') as manutencao,
         sum(c.valor) filter (where c.categoria = 'folha_rateada') as folha_rateada,
         sum(c.valor) filter (where c.categoria = 'outros') as outros
    from public.vehicle_costs c where c.is_demo is true group by 1, 2
), km as (
  select m.veiculo_id, date_trunc('month', m.data_roteiro)::date as competencia,
         sum(m.km_real) as km_real
    from public.route_metrics m where m.is_demo is true and m.veiculo_id is not null group by 1, 2
)
select v.id as veiculo_id, v.placa, v.placa as veiculo, v.modelo, k.competencia,
       coalesce(c.combustivel, 0) as combustivel,
       coalesce(o.manutencao, 0) as manutencao,
       coalesce(o.folha_rateada, 0) as folha_rateada,
       coalesce(o.outros, 0) as outros,
       coalesce(c.combustivel, 0) + coalesce(o.manutencao, 0) + coalesce(o.folha_rateada, 0) + coalesce(o.outros, 0) as custo_total,
       coalesce(m.km_real, 0) as km_real,
       round((coalesce(c.combustivel, 0) + coalesce(o.manutencao, 0) + coalesce(o.folha_rateada, 0) + coalesce(o.outros, 0)) / nullif(m.km_real, 0), 2) as custo_por_km
  from chaves k join public.veiculos v on v.id = k.veiculo_id
  left join comb c on c.veiculo_id = k.veiculo_id and c.competencia = k.competencia
  left join oc o on o.veiculo_id = k.veiculo_id and o.competencia = k.competencia
  left join km m on m.veiculo_id = k.veiculo_id and m.competencia = k.competencia
 where v.placa like 'DEM%';

create or replace view public.vw_fms_produtividade_km with (security_invoker = true) as
select date_trunc('month', m.data_roteiro)::date as mes,
       m.veiculo_id, v.placa as veiculo,
       sum(m.km_real) as km_real,
       sum(m.entregas)::integer as entregas,
       sum(m.coletas)::integer as coletas,
       round(sum(m.km_real) / nullif(sum(m.entregas + m.coletas), 0), 2) as km_por_entrega
  from public.route_metrics m
  join public.veiculos v on v.id = m.veiculo_id
 where m.is_demo is true and v.placa like 'DEM%'
 group by 1, 2, 3;

create or replace view public.vw_fms_scorecard with (security_invoker = true) as
with metricas as (
  select m.motorista_id, m.veiculo_id,
         avg(m.aderencia_pct) as aderencia_pct,
         sum(m.entregas)::bigint as entregas,
         sum(m.km_real) as km_real,
         sum(coalesce(f.litros, 0)) as litros
    from public.route_metrics m
    left join public.fuel_logs f on f.veiculo_id = m.veiculo_id and f.fuel_date = m.data_roteiro and f.is_demo is true
   where m.is_demo is true and m.motorista_id is not null
   group by m.motorista_id, m.veiculo_id
)
select p.id as motorista_id, p.nome as motorista, v.placa,
       round(x.aderencia_pct, 1) as aderencia_pct,
       round(x.km_real / nullif(x.litros, 0), 2) as consumo_medio_km_l,
       0::bigint as ocorrencias, x.entregas, x.km_real
  from metricas x
  join public.perfis_usuarios p on p.id = x.motorista_id
  join public.veiculos v on v.id = x.veiculo_id;

grant select on public.vw_mps_gantt, public.vw_vmi_producao_terceirizada, public.vw_vmi_movimentos,
  public.vw_fms_custo_veiculo, public.vw_fms_produtividade_km, public.vw_fms_scorecard to authenticated;

-- Parâmetro exigido pelo TMS-G2 para que a capacidade cadastral apareça no quadro.
insert into public.operational_parameters (chave, valor)
values ('temporada', '{"atual":"inverno"}'::jsonb)
on conflict (chave) do update set valor = excluded.valor;

-- Métricas demo por roteiro e motorista/profile disponível no ambiente demo.
insert into public.route_metrics (roteiro_id, data_roteiro, veiculo_id, motorista_id, km_planejado, km_real, coletas, entregas, aderencia_pct, saida_real, retorno_real, is_demo)
select r.id, r.data_roteiro, r.veiculo_id,
       coalesce(r.motorista_id, (select p.id from public.perfis_usuarios p order by p.created_at limit 1)),
       100 + (row_number() over (order by r.id) * 3),
       86 + (row_number() over (order by r.id) * 3),
       2, 3, 88 + ((row_number() over (order by r.id)) % 10),
       r.created_at + interval '7 hours', r.created_at + interval '15 hours', true
  from public.roteiros_diarios r
  join public.veiculos v on v.id = r.veiculo_id
 where v.placa like 'DEM%'
on conflict (roteiro_id) do update set
  motorista_id = excluded.motorista_id, km_planejado = excluded.km_planejado,
  km_real = excluded.km_real, coletas = excluded.coletas, entregas = excluded.entregas,
  aderencia_pct = excluded.aderencia_pct, saida_real = excluded.saida_real,
  retorno_real = excluded.retorno_real, is_demo = true;

insert into public.fuel_logs (veiculo_id, fuel_date, odometro_km, litros, valor_total, is_demo)
select v.id, r.data_roteiro, 10000 + (row_number() over (order by r.id) * 93), 32 + ((row_number() over (order by r.id)) % 9), 210 + ((row_number() over (order by r.id)) % 9) * 17, true
  from public.roteiros_diarios r
  join public.veiculos v on v.id = r.veiculo_id
 where v.placa like 'DEM%'
   and not exists (select 1 from public.fuel_logs f where f.veiculo_id = v.id and f.fuel_date = r.data_roteiro and f.is_demo is true);

insert into public.vehicle_costs (veiculo_id, competencia, categoria, valor, descricao, is_demo)
select v.id, date_trunc('month', current_date)::date, c.categoria,
       case c.categoria when 'manutencao' then 480 when 'folha_rateada' then 1250 else 120 end,
       'Custo sintético de demonstração offline.', true
  from public.veiculos v
 cross join (values ('manutencao'::text), ('folha_rateada'::text), ('outros'::text)) c(categoria)
 where v.placa like 'DEM%'
on conflict (veiculo_id, competencia, categoria) do update set valor = excluded.valor, descricao = excluded.descricao, is_demo = true;
