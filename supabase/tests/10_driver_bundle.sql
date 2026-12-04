begin;
select plan(4);
select function_returns('public', 'rpc_driver_bundle', 'jsonb', 'bundle do motorista retorna jsonb');
select function_returns('public', 'rpc_meus_dados', 'record', 'meus dados retorna record');
select has_table('public', 'operational_events', 'fila de eventos existe');
select has_column('public', 'route_stops', 'version', 'paradas têm version');
select * from finish(); rollback;
