begin;
select plan(4);
select has_table('public', 'roteiros_diarios', 'roteiros_diarios existe');
select has_table('public', 'route_stops', 'route_stops existe');
select has_table('public', 'movements', 'movements existe');
select policies_are('public', 'roteiros_diarios', ARRAY['route_read_scoped', 'route_manage'], 'políticas de rota permanecem declaradas');
select * from finish(); rollback;
