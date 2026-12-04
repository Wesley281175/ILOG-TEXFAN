create or replace function public.rpc_driver_bundle(p_date date, p_all boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.rota order by x.rota->>'janela'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'roteiro_id', r.id, 'version', r.version, 'data', r.data_roteiro, 'janela', r.janela, 'rota_macro', r.rota_macro,
      'veiculo', jsonb_build_object('placa', v.placa, 'modelo', v.modelo),
      'stops', (select coalesce(jsonb_agg(jsonb_build_object(
                  'stop_id', s.id, 'ordem', s.ordem_parada, 'status', s.status,
                  'terceiro', e.razao_social, 'cidade', e.cidade,
                  'movimentos', (select coalesce(jsonb_agg(jsonb_build_object(
                                   'tipo', m.tipo, 'pecas', m.quantidade_pecas,
                                   'of', o.numero_of, 'referencia', o.referencia_produto)), '[]'::jsonb)
                                   from public.movements m left join public.ordens_fabricacao o on o.id = m.of_id
                                  where m.stop_id = s.id)
                ) order by s.ordem_parada), '[]'::jsonb)
                  from public.route_stops s left join public.entidades_terceiras e on e.id = s.entidade_id
                 where s.roteiro_id = r.id)
    ) as rota
    from public.roteiros_diarios r left join public.veiculos v on v.id = r.veiculo_id
   where auth.uid() is not null and r.data_roteiro = p_date
     and (r.motorista_id = auth.uid() or (p_all and private.has_any_scope(array['inspecao_global'])))
  ) x
$$;
revoke all on function public.rpc_driver_bundle(date, boolean) from public, anon;
grant execute on function public.rpc_driver_bundle(date, boolean) to authenticated;
