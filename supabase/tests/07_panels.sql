begin;
select plan(5);
select has_view('public', 'vw_mps_variacao_plano', 'view MPS-G2 existe');
select has_view('public', 'vw_cidades_operacao', 'view de cidades existe');
select function_returns('public', 'rpc_kanban_routes', 'record', 'RPC de kanban existe');
select function_returns('public', 'rpc_poc_s1_horas_planejamento', 'record', 'RPC S1 existe');
select function_returns('public', 'rpc_fms_scorecard', 'record', 'RPC FMS existe');
select * from finish(); rollback;
