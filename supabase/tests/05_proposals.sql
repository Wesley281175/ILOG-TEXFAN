begin;
select plan(4);
select has_table('public', 'route_change_proposals', 'propostas existem');
select has_table('public', 'route_change_proposal_history', 'histórico de propostas existe');
select function_returns('public', 'create_route_change_proposal', 'jsonb', 'criação retorna jsonb');
select function_returns('public', 'decide_route_change_proposal', 'jsonb', 'decisão retorna jsonb');
select * from finish(); rollback;
