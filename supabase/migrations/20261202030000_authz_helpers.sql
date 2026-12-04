-- ANTES: compare com pg_get_functiondef('private.can_read_route(uuid)'::regprocedure) da 4.0.
-- A leitura global da inspetora é regra operacional intencional e NÃO pode ser removida.

create or replace function private.role_caps(p_papel text) returns text[]
language sql immutable as $$
  select case p_papel
    when 'gestor_admin'     then array['admin_sistema','editar_planejamento','ler_gerencial','ler_todas_rotas','ver_auditoria']
    when 'distribuidor'     then array['aprovar_propostas','editar_propostas','editar_planejamento','ler_gerencial','ler_todas_rotas','ver_auditoria']
    when 'aux_distribuidor' then array['editar_propostas','editar_planejamento','ler_gerencial','ler_todas_rotas']
    when 'inspetora'        then array['ler_todas_rotas','registrar_inspecao']
    when 'motorista'        then array['registrar_evento_proprio']
    else array[]::text[]
  end
$$;

create or replace function private.has_capability(p_cap text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis_usuarios p
     where p.id = auth.uid() and p.ativo is true
       and p_cap = any (private.role_caps(p.papel::text)))
$$;

-- Escopo explícito, ou implícito para perfis de gestão; inspecao_global é implícito só da inspetora.
create or replace function private.has_any_scope(p_scopes text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis_usuarios p
     where p.id = auth.uid() and p.ativo is true
       and (p.papel::text in ('gestor_admin','distribuidor','aux_distribuidor')
            or p.escopos && p_scopes
            or ('inspecao_global' = any (p_scopes) and p.papel::text = 'inspetora')))
$$;

create or replace function private.can_read_route(p_route_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis_usuarios p
     where p.id = auth.uid() and p.ativo is true
       and (
         p.papel::text in ('gestor_admin','distribuidor','aux_distribuidor','inspetora')   -- inspetora: TODAS as rotas
         or 'inspecao_global' = any (p.escopos)
         or (p.papel::text = 'pcp_consulta' and p.escopos && array['gestao','tms_t1','tms_full']::text[])
         or (p.papel::text = 'motorista' and exists (
               select 1 from public.roteiros_diarios r
                where r.id = p_route_id and r.motorista_id = p.id))))
$$;

-- Auditoria alinhada às colunas reais: table_name/record_id/before_data/after_data.
create or replace function private.write_audit(p_action text, p_entity text, p_entity_id text, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, action, table_name, record_id, after_data)
  values (auth.uid(), p_action, p_entity,
          case when p_entity_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               then p_entity_id::uuid end,
          coalesce(p_details, '{}'::jsonb));
end $$;

-- Só gestor_admin altera papel, ativo, escopos e o atributo legado. Service role (uid nulo) passa.
create or replace function private.guard_perfil_privileged() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and (new.papel is distinct from old.papel or new.ativo is distinct from old.ativo
          or new.escopos is distinct from old.escopos or new.inspetora is distinct from old.inspetora)
     and not private.has_capability('admin_sistema') then
    raise exception 'forbidden_privileged_profile_change' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_perfil_privileged on public.perfis_usuarios;
create trigger trg_guard_perfil_privileged before update on public.perfis_usuarios
  for each row execute function private.guard_perfil_privileged();

-- Auditoria do botão "Modo inspeção" (acesso amplo → trilha LGPD).
create or replace function public.log_inspection_mode(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_any_scope(array['inspecao_global']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.write_audit(case when p_on then 'inspection_mode_on' else 'inspection_mode_off' end,
                              'perfis_usuarios', auth.uid()::text, '{}'::jsonb);
end $$;
revoke all on function public.log_inspection_mode(boolean) from public, anon;
grant execute on function public.log_inspection_mode(boolean) to authenticated;
