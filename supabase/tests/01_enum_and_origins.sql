begin;
select plan(3);
select has_type('public', 'data_origin', 'data_origin existe');
select enum_has_value('public.data_origin', 'demo', 'data_origin aceita demo');
select enum_has_value('public.data_origin', 'contingencia', 'data_origin aceita contingencia');
select * from finish(); rollback;
