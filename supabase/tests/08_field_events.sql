begin;
select plan(5);
select has_table('public', 'operational_events', 'eventos operacionais existem');
select col_type_is('public', 'operational_events', 'device_id', 'text', 'device_id é text');
select col_type_is('public', 'operational_events', 'entity_type', 'text', 'entity_type é text');
select function_returns('public', 'record_field_event', 'jsonb', 'RPC de eventos retorna jsonb');
select col_is_unique('public', 'operational_events', 'client_event_id', 'client_event_id é único');
select * from finish(); rollback;
