-- Prepared locally from Guia v3; server-side city filter/RPC remains unvalidated against the operational DB. Not applied.
-- (a) Cidade nunca pode ser nome de pessoa.
create or replace function private.guard_cidade_not_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.cidade is not null and exists (select 1 from public.perfis_usuarios p
                                         where lower(btrim(p.nome)) = lower(btrim(new.cidade))) then
    raise exception 'cidade_must_not_be_a_person_name' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists trg_cidade_not_person on public.entidades_terceiras;
create trigger trg_cidade_not_person before insert or update of cidade on public.entidades_terceiras
  for each row execute function private.guard_cidade_not_person();
-- Diagnóstico de dados já contaminados (rodar em homologação; corrigir na origem, não mascarar):
--   select id, cidade from public.entidades_terceiras
--    where lower(btrim(cidade)) in (select lower(btrim(nome)) from public.perfis_usuarios);

-- (b) Minimização (LGPD): CNPJ/endereço de MEI fora do SELECT geral; saem por RPC com capacidade.
-- Lista explícita alinhada ao schema real; nenhuma consulta existente usa select('*').
revoke select on public.entidades_terceiras from authenticated;
grant select (id, sisplan_entity_id, razao_social, cidade, uf, rota_macro, mei, servicos, maquinas, colaboradores,
              especialidades, restricoes, calendario, ativo, latitude, longitude, data_origin, source_updated_at)
  on public.entidades_terceiras to authenticated;

-- (c) Leitura por escopo (políticas ADITIVAS; as existentes permanecem e são OR).
create policy ofs_read_by_scope on public.ordens_fabricacao for select to authenticated
  using (private.has_any_scope(array['mps_t1','mps_full','vmi_t1','vmi_full','gestao']));
create policy entidades_read_by_scope on public.entidades_terceiras for select to authenticated
  using (private.has_any_scope(array['mps_t1','mps_full','vmi_t1','vmi_full','tms_full','gestao']));
create policy capacity_read_by_scope on public.capacity_slots for select to authenticated
  using (private.has_any_scope(array['vmi_full','mps_full','gestao']));

-- (d) Views dos gráficos/tabelas. Origem sempre exposta; API prevalece sobre contingência no mesmo identificador.
create or replace view public.vw_cidades_operacao with (security_invoker = true) as
select distinct btrim(cidade) as cidade from public.entidades_terceiras
 where ativo is true and cidade is not null and btrim(cidade) <> '';

create or replace view public.vw_mps_rastreabilidade with (security_invoker = true) as   -- MPS-T1
select distinct on (coalesce(o.sisplan_record_id, o.id::text))
       o.id as of_id, o.numero_of, e.razao_social as entidade, e.cidade, o.quantidade_pecas,
       o.prazo_entrega, o.status, o.data_origin
  from public.ordens_fabricacao o left join public.entidades_terceiras e on e.id = o.entidade_id
 order by coalesce(o.sisplan_record_id, o.id::text), (o.data_origin <> 'sisplan_api'), o.data_origin;

create or replace view public.vw_mps_gantt with (security_invoker = true) as             -- MPS-G1
select o.id as of_id, o.numero_of, e.id as celula_id, e.razao_social as celula, e.rota_macro,
       o.data_inicio_programada, o.data_fim_programada, o.prazo_entrega, o.status,
       o.quantidade_pecas, o.data_origin
  from public.ordens_fabricacao o join public.entidades_terceiras e on e.id = o.entidade_id;

create or replace view public.vw_mps_variacao_plano with (security_invoker = true) as    -- MPS-G2
select plan_date, causa, count(*)::integer as ofs_alteradas
  from public.plan_changes group by plan_date, causa;

create or replace view public.vw_mps_disponibilidade_pos_corte with (security_invoker = true) as
select c.effective_date, c.turno, c.servico, e.id as entidade_id, e.razao_social as entidade,
       c.effective_pcs, c.committed_pcs, greatest(c.effective_pcs - c.committed_pcs, 0) as disponivel_pcs, c.data_origin
  from public.capacity_slots c join public.entidades_terceiras e on e.id = c.entidade_id
 where c.effective_date >= current_date;

create or replace view public.vw_vmi_matriz_capacidade with (security_invoker = true) as  -- VMI-G1 (próximos 7 dias)
select e.id as entidade_id, e.razao_social, e.rota_macro,
       sum(c.nominal_pcs)::integer as nominal_pcs, sum(c.effective_pcs)::integer as efetiva_pcs,
       sum(c.committed_pcs)::integer as comprometida_pcs,
       (select count(distinct a.of_id) from public.capacity_allocations a
          join public.capacity_slots s on s.id = a.slot_id
         where s.entidade_id = e.id and s.effective_date between current_date and current_date + 6)::integer as ofs_comprometidas,
       round(100.0 * sum(c.effective_pcs) / nullif(sum(c.nominal_pcs), 0), 1) as efetividade_pct,
       round(100.0 * sum(c.committed_pcs) / nullif(sum(c.effective_pcs), 0), 1) as carga_pct,
       case when 100.0 * sum(c.committed_pcs) / nullif(sum(c.effective_pcs), 0) >= 90 then 'sobrecarregado'
            when 100.0 * sum(c.committed_pcs) / nullif(sum(c.effective_pcs), 0) <= 50 then 'ociosidade'
            else 'equilibrado' end as situacao
  from public.entidades_terceiras e join public.capacity_slots c on c.entidade_id = e.id
 where c.effective_date between current_date and current_date + 6
 group by e.id, e.razao_social, e.rota_macro;

-- VMI-G2. Formato do calendário (contrato interno do app):
-- {"indisponibilidades":[{"inicio":"2026-12-24","fim":"2027-01-03","motivo":"recesso"}]}
create or replace view public.vw_vmi_heatmap_disponibilidade with (security_invoker = true) as
select e.id as entidade_id, e.razao_social, e.rota_macro, d::date as dia,
       coalesce(sum(greatest(c.effective_pcs - c.committed_pcs, 0)), 0)::integer as disponivel_pcs,
       exists (select 1 from jsonb_array_elements(coalesce(e.calendario->'indisponibilidades', '[]'::jsonb)) i
                where d::date between (i->>'inicio')::date and (i->>'fim')::date) as indisponivel
  from public.entidades_terceiras e
 cross join generate_series(current_date, current_date + 13, interval '1 day') d
  left join public.capacity_slots c on c.entidade_id = e.id and c.effective_date = d::date
 where e.ativo is true
 group by e.id, e.razao_social, e.rota_macro, e.calendario, d;

create or replace view public.vw_vmi_producao_terceirizada with (security_invoker = true) as   -- VMI-T1 / aba Produção (sem CNPJ)
select r.of_id, r.numero_of, r.entidade, r.cidade, o.servico, r.quantidade_pecas, r.prazo_entrega, r.status, r.data_origin
  from public.vw_mps_rastreabilidade r join public.ordens_fabricacao o on o.id = r.of_id;

create or replace view public.vw_tms_densidade with (security_invoker = true) as          -- TMS-G1
select e.id as entidade_id, e.razao_social, e.cidade, e.rota_macro, e.latitude, e.longitude,
       count(m.id) filter (where m.tipo = 'coleta')::integer as coletas,
       count(m.id) filter (where m.tipo = 'entrega')::integer as entregas
  from public.entidades_terceiras e
  join public.route_stops s on s.entidade_id = e.id
  join public.roteiros_diarios r on r.id = s.roteiro_id and r.data_roteiro >= current_date - 30
  left join public.movements m on m.stop_id = s.id
 where e.latitude is not null and e.longitude is not null
 group by e.id, e.razao_social, e.cidade, e.rota_macro, e.latitude, e.longitude;

create or replace view public.vw_tms_ocupacao_carga with (security_invoker = true) as     -- TMS-G2
select r.id as roteiro_id, r.data_roteiro, r.janela, v.placa, v.modelo, tp.temporada,
       case tp.temporada when 'inverno' then v.pecas_inverno when 'verao' then v.pecas_verao end as capacidade_pecas,
       coalesce(sum(m.quantidade_pecas) filter (where m.tipo = 'coleta'), 0)::integer as pecas_coleta,
       coalesce(sum(m.quantidade_pecas) filter (where m.tipo = 'entrega'), 0)::integer as pecas_entrega
  from public.roteiros_diarios r
  join public.veiculos v on v.id = r.veiculo_id
  left join public.route_stops s on s.roteiro_id = r.id
  left join public.movements m on m.stop_id = s.id
  left join (select valor->>'atual' as temporada from public.operational_parameters where chave = 'temporada') tp on true
 group by r.id, r.data_roteiro, r.janela, v.placa, v.modelo, tp.temporada, v.pecas_inverno, v.pecas_verao;

create or replace view public.vw_fms_custo_veiculo with (security_invoker = true) as      -- FMS-G1
with chaves as (
  select veiculo_id, date_trunc('month', fuel_date)::date as competencia from public.fuel_logs
  union select veiculo_id, competencia from public.vehicle_costs
  union select veiculo_id, date_trunc('month', data_roteiro)::date from public.route_metrics where veiculo_id is not null),
comb as (select veiculo_id, date_trunc('month', fuel_date)::date as competencia, sum(valor_total) as valor, sum(litros) as litros
           from public.fuel_logs group by 1, 2),
oc as (select veiculo_id, competencia,
              sum(valor) filter (where categoria = 'manutencao') as manutencao,
              sum(valor) filter (where categoria = 'folha_rateada') as folha_rateada,
              sum(valor) filter (where categoria = 'outros') as outros
         from public.vehicle_costs group by 1, 2),
km as (select veiculo_id, date_trunc('month', data_roteiro)::date as competencia, sum(km_real) as km_real
         from public.route_metrics where veiculo_id is not null group by 1, 2)
select v.id as veiculo_id, v.placa, v.modelo, k.competencia,
       coalesce(c.valor, 0) as combustivel, coalesce(o.manutencao, 0) as manutencao,
       coalesce(o.folha_rateada, 0) as folha_rateada, coalesce(o.outros, 0) as outros,
       coalesce(c.valor, 0) + coalesce(o.manutencao, 0) + coalesce(o.folha_rateada, 0) + coalesce(o.outros, 0) as custo_total,
       coalesce(m.km_real, 0) as km_real,
       round((coalesce(c.valor, 0) + coalesce(o.manutencao, 0) + coalesce(o.folha_rateada, 0) + coalesce(o.outros, 0))
             / nullif(m.km_real, 0), 2) as custo_por_km
  from chaves k join public.veiculos v on v.id = k.veiculo_id
  left join comb c on c.veiculo_id = k.veiculo_id and c.competencia = k.competencia
  left join oc o on o.veiculo_id = k.veiculo_id and o.competencia = k.competencia
  left join km m on m.veiculo_id = k.veiculo_id and m.competencia = k.competencia;

create or replace view public.vw_fms_produtividade_km with (security_invoker = true) as   -- FMS-G2
select date_trunc('month', data_roteiro)::date as competencia, veiculo_id,
       sum(km_real) as km_real, sum(entregas)::integer as entregas, sum(coletas)::integer as coletas
  from public.route_metrics where veiculo_id is not null group by 1, 2;

grant select on public.vw_cidades_operacao, public.vw_mps_rastreabilidade, public.vw_mps_gantt,
  public.vw_mps_variacao_plano, public.vw_mps_disponibilidade_pos_corte, public.vw_vmi_matriz_capacidade,
  public.vw_vmi_heatmap_disponibilidade, public.vw_vmi_producao_terceirizada, public.vw_tms_densidade,
  public.vw_tms_ocupacao_carga, public.vw_fms_custo_veiculo, public.vw_fms_produtividade_km to authenticated;

-- (e) RPCs de leitura com guarda explícita (SECURITY DEFINER só onde há dado pessoal/nomes).

-- Kanban + roteiro diário. Filtros ANTES do limite. total_rows revela truncamento.
create or replace function public.rpc_kanban_routes(
  p_date date, p_driver uuid default null, p_city text default null,
  p_limit integer default 200, p_offset integer default 0)
returns table (roteiro_id uuid, data_roteiro date, janela text, rota_macro text, veiculo_modelo text, placa text,
               motorista_id uuid, motorista_nome text, motorista_papel text,
               stop_id uuid, ordem_parada integer, stop_status text,
               entidade_id uuid, terceiro text, cidade text, rota_sugerida text,
               movimento_tipo text, movimento_pecas integer, numero_of text, referencia_produto text,
               data_origin public.data_origin, total_rows bigint)
language sql stable security definer set search_path = '' as $$
  select r.id, r.data_roteiro, r.janela, r.rota_macro, v.modelo, v.placa,
         pr.id, pr.nome, pr.papel::text,
         s.id, s.ordem_parada, s.status,
         e.id, e.razao_social, e.cidade, coalesce(r.rota_macro, e.rota_macro),
         m.tipo, m.quantidade_pecas, o.numero_of, o.referencia_produto, o.data_origin,
         count(*) over ()
    from public.roteiros_diarios r
    left join public.veiculos v on v.id = r.veiculo_id
    left join public.perfis_usuarios pr on pr.id = r.motorista_id
    join public.route_stops s on s.roteiro_id = r.id
    left join public.entidades_terceiras e on e.id = s.entidade_id
    left join public.movements m on m.stop_id = s.id
    left join public.ordens_fabricacao o on o.id = m.of_id
   where r.data_roteiro = p_date
     and private.can_read_route(r.id)
     and (p_driver is null or r.motorista_id = p_driver)
     and (p_city is null or e.cidade = p_city)
   order by r.janela, r.id, s.ordem_parada
   limit least(coalesce(p_limit, 200), 500) offset greatest(coalesce(p_offset, 0), 0)
$$;

create or replace function public.rpc_equipe_campo() returns table (id uuid, nome text, papel text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome, p.papel::text from public.perfis_usuarios p
   where p.ativo is true and p.papel::text in ('motorista', 'inspetora')
     and private.has_any_scope(array['tms_t1', 'tms_full', 'fms', 'gestao'])
   order by p.nome
$$;

create or replace function public.rpc_terceiros_cadastro()   -- VMI-T1 / aba Cadastro (CNPJ/endereço só para quem edita)
returns table (id uuid, sisplan_entity_id text, razao_social text, cnpj text, endereco text, cidade text, uf text,
               mei boolean, colaboradores integer, ativo boolean, data_origin public.data_origin)
language sql stable security definer set search_path = '' as $$
  select e.id, e.sisplan_entity_id, e.razao_social, e.cnpj, e.endereco, e.cidade, e.uf, e.mei, e.colaboradores, e.ativo, e.data_origin
    from public.entidades_terceiras e where private.has_capability('editar_planejamento') order by e.razao_social
$$;

create or replace function public.rpc_fms_scorecard(p_month date)   -- FMS-T1
returns table (motorista_id uuid, motorista text, placas text, aderencia_pct numeric, consumo_medio_km_l numeric,
               ocorrencias bigint, entregas bigint, km_real numeric)
language sql stable security definer set search_path = '' as $$
  with dia as (
    select m.motorista_id, m.veiculo_id, m.data_roteiro, sum(m.km_real) as km, avg(m.aderencia_pct) as ader,
           sum(m.entregas) as ent
      from public.route_metrics m
     where m.data_roteiro >= date_trunc('month', p_month)::date
       and m.data_roteiro <  (date_trunc('month', p_month) + interval '1 month')::date
     group by 1, 2, 3)
  select pr.id, pr.nome, string_agg(distinct v.placa, ', '), round(avg(d.ader), 1),
         round(sum(d.km) / nullif(sum(f.litros), 0), 2),
         (select count(*) from public.operational_events e
           where e.actor_id = pr.id and e.event_type = 'exception'
             and e.occurred_at >= date_trunc('month', p_month)
             and e.occurred_at <  date_trunc('month', p_month) + interval '1 month'),
         sum(d.ent)::bigint, sum(d.km)
    from dia d
    join public.perfis_usuarios pr on pr.id = d.motorista_id
    left join public.veiculos v on v.id = d.veiculo_id
    left join lateral (select sum(litros) as litros from public.fuel_logs f
                        where f.veiculo_id = d.veiculo_id and f.fuel_date = d.data_roteiro) f on true
   where private.has_any_scope(array['fms', 'gestao'])
   group by pr.id, pr.nome
$$;

create or replace function public.rpc_meus_dados(p_from date, p_to date)   -- tela "Meus Dados" do motorista
returns table (data_roteiro date, entregas integer, coletas integer, km_real numeric, aderencia_pct numeric)
language sql stable security definer set search_path = '' as $$
  select m.data_roteiro, m.entregas, m.coletas, m.km_real, m.aderencia_pct
    from public.route_metrics m
   where auth.uid() is not null and m.motorista_id = auth.uid()
     and m.data_roteiro between p_from and least(p_to, p_from + 92)
   order by m.data_roteiro desc
$$;

-- (f) Painéis de sucesso da PoC (funções: agregam sem expor linhas individuais). Sem baseline => 'sem_baseline'.
create or replace function public.rpc_poc_s1_horas_planejamento()
returns table (semana date, horas numeric, baseline numeric, meta_pct numeric, reducao_pct numeric, situacao text)
language sql stable security definer set search_path = '' as $$
  with sem as (select date_trunc('week', work_date)::date as semana, round(sum(minutes) / 60.0, 2) as horas
                 from public.planning_time_logs group by 1),
       b as (select baseline_value from public.poc_baselines where indicator = 'S1_HORAS_PLANEJAMENTO_SEMANA'
              order by registered_at desc limit 1),
       t as (select target_value from public.poc_targets where indicator = 'S1_HORAS_PLANEJAMENTO_SEMANA')
  select s.semana, s.horas, b.baseline_value, t.target_value,
         round(100 * (b.baseline_value - s.horas) / nullif(b.baseline_value, 0), 1),
         case when b.baseline_value is null then 'sem_baseline'
              when 100 * (b.baseline_value - s.horas) / b.baseline_value >= t.target_value then 'meta_atingida'
              else 'abaixo_da_meta' end
    from sem s left join b on true left join t on true
   where private.has_any_scope(array['roi', 'gestao']) order by s.semana
$$;

create or replace function public.rpc_poc_s2_eficiencia_rotas()
returns table (semana date, km_real numeric, km_planejado numeric, km_vs_planejado_pct numeric, km_por_parada numeric,
               baseline numeric, meta_pct numeric, reducao_pct numeric, situacao text)
language sql stable security definer set search_path = '' as $$
  with sem as (select date_trunc('week', data_roteiro)::date as semana, sum(km_real) as km_real, sum(km_planejado) as km_plan,
                      sum(coletas + entregas) as paradas
                 from public.route_metrics group by 1),
       b as (select baseline_value from public.poc_baselines where indicator = 'S2_KM_POR_PARADA' order by registered_at desc limit 1),
       t as (select target_value from public.poc_targets where indicator = 'S2_KM_POR_PARADA')
  select s.semana, s.km_real, s.km_plan, round(100 * s.km_real / nullif(s.km_plan, 0), 1),
         round(s.km_real / nullif(s.paradas, 0), 2), b.baseline_value, t.target_value,
         round(100 * (b.baseline_value - s.km_real / nullif(s.paradas, 0)) / nullif(b.baseline_value, 0), 1),
         case when b.baseline_value is null then 'sem_baseline'
              when 100 * (b.baseline_value - s.km_real / nullif(s.paradas, 0)) / b.baseline_value >= t.target_value then 'meta_atingida'
              else 'abaixo_da_meta' end
    from sem s left join b on true left join t on true
   where private.has_any_scope(array['roi', 'gestao']) order by s.semana
$$;

create or replace function public.rpc_poc_s3_fill_rate()
returns table (semana date, ofs_alocadas bigint, dentro_da_capacidade bigint, fill_rate_pct numeric, meta_pct numeric, situacao text)
language sql stable security definer set search_path = '' as $$
  with sem as (select date_trunc('week', allocated_at)::date as semana, count(*) as n,
                      count(*) filter (where within_capacity) as ok
                 from public.capacity_allocations group by 1),
       t as (select target_value from public.poc_targets where indicator = 'S3_FILL_RATE')
  select s.semana, s.n, s.ok, round(100.0 * s.ok / nullif(s.n, 0), 1), t.target_value,
         case when 100.0 * s.ok / nullif(s.n, 0) >= t.target_value then 'meta_atingida' else 'abaixo_da_meta' end
    from sem s left join t on true
   where private.has_any_scope(array['roi', 'gestao']) order by s.semana
$$;

create or replace function public.rpc_poc_s4_custos_adocao()
returns table (mes date, veiculos_com_custo_km integer, total_veiculos integer, cobertura_custo_km_pct numeric,
               adocao_pct numeric, mediana_registro_s numeric, p90_registro_s numeric,
               situacao_cobertura text, situacao_adocao text, situacao_tempo text)
language sql stable security definer set search_path = '' as $$
  with meses as (select distinct date_trunc('month', data_roteiro)::date as mes from public.route_metrics),
  cob as (select ms.mes, count(distinct v.id) filter (where
            exists (select 1 from public.route_metrics m where m.veiculo_id = v.id and m.km_real > 0
                      and date_trunc('month', m.data_roteiro)::date = ms.mes)
            and exists (select 1 from public.fuel_logs f where f.veiculo_id = v.id and f.valor_total > 0
                      and date_trunc('month', f.fuel_date)::date = ms.mes)) as ok,
          count(distinct v.id) as total
          from meses ms cross join public.veiculos v group by ms.mes),
  dias as (select distinct m.motorista_id, m.data_roteiro from public.route_metrics m where m.motorista_id is not null),
  ad as (select date_trunc('month', d.data_roteiro)::date as mes, count(*) as dias,
                count(*) filter (where exists (select 1 from public.operational_events e
                      where e.actor_id = d.motorista_id
                        and (e.occurred_at at time zone 'America/Sao_Paulo')::date = d.data_roteiro)) as com
           from dias d group by 1),
  tm as (select date_trunc('month', occurred_at)::date as mes,
                percentile_cont(0.5) within group (order by ui_elapsed_ms) / 1000.0 as med,
                percentile_cont(0.9) within group (order by ui_elapsed_ms) / 1000.0 as p90
           from public.operational_events
          where event_type in ('collected', 'delivered') and ui_elapsed_ms is not null group by 1)
  select c.mes, c.ok::integer, c.total::integer, round(100.0 * c.ok / nullif(c.total, 0), 1),
         round(100.0 * a.com / nullif(a.dias, 0), 1), round(t.med, 1), round(t.p90, 1),
         case when 100.0 * c.ok / nullif(c.total, 0) >= (select target_value from public.poc_targets where indicator = 'S4_COBERTURA_CUSTO_KM')
              then 'meta_atingida' else 'abaixo_da_meta' end,
         case when a.dias is null then 'sem_dados'
              when 100.0 * a.com / nullif(a.dias, 0) >= (select target_value from public.poc_targets where indicator = 'S4_ADOCAO_APP')
              then 'meta_atingida' else 'abaixo_da_meta' end,
         case when t.med is null then 'sem_dados'
              when t.med < (select target_value from public.poc_targets where indicator = 'S4_TEMPO_REGISTRO_S')
              then 'meta_atingida' else 'abaixo_da_meta' end
    from cob c left join ad a on a.mes = c.mes left join tm t on t.mes = c.mes
   where private.has_any_scope(array['roi', 'gestao']) order by c.mes
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.rpc_kanban_routes(date,uuid,text,integer,integer)', 'public.rpc_equipe_campo()',
    'public.rpc_terceiros_cadastro()', 'public.rpc_fms_scorecard(date)', 'public.rpc_meus_dados(date,date)',
    'public.rpc_poc_s1_horas_planejamento()', 'public.rpc_poc_s2_eficiencia_rotas()',
    'public.rpc_poc_s3_fill_rate()', 'public.rpc_poc_s4_custos_adocao()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
