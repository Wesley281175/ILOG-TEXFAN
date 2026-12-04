begin;
select plan(3);
select has_table('public', 'app_environment', 'app_environment existe');
select col_is_pk('public', 'app_environment', 'id', 'app_environment usa id como chave');
select function_returns('private', 'current_env', 'text', 'current_env retorna text');
select * from finish(); rollback;
