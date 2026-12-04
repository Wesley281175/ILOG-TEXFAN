begin;
select plan(4);
select has_table('public', 'sisplan_contingency_state', 'estado de contingência existe');
select has_table('public', 'contingency_imports', 'imports de contingência existem');
select function_returns('public', 'set_sisplan_contingency', 'jsonb', 'ativação de contingência retorna jsonb');
select function_returns('public', 'promote_contingency_import', 'jsonb', 'promoção de contingência retorna jsonb');
select * from finish(); rollback;
