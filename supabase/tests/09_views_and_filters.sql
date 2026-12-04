begin;
select plan(4);
select has_view('public', 'vw_mps_gantt', 'view MPS-G1 existe');
select has_view('public', 'vw_tms_rotas', 'view TMS-G1 existe');
select has_view('public', 'vw_vmi_matriz_capacidade', 'view VMI-G1 existe');
select has_view('public', 'vw_fms_scorecard', 'view FMS-G1 existe');
select * from finish(); rollback;
