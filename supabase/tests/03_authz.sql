begin;
select plan(4);
select function_returns('private', 'role_caps', 'text[]', 'role_caps retorna text[]');
select function_returns('private', 'can_read_route', 'boolean', 'can_read_route retorna boolean');
select function_returns('private', 'has_capability', 'boolean', 'has_capability retorna boolean');
select function_returns('private', 'write_audit', 'void', 'write_audit retorna void');
select * from finish(); rollback;
