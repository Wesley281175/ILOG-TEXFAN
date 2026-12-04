-- Migration 08 — eventos de campo/offline, opção B.
-- Preparada localmente. NÃO APLICAR sem revisão PostgreSQL autorizada.
-- Usa o schema real: device_id text, entity_type/entity_id, event_status enum e client_event_id NOT NULL UNIQUE.

CREATE TABLE IF NOT EXISTS public.device_registrations (
  device_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.perfis_usuarios(id),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  app_version text
);
ALTER TABLE public.device_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.device_registrations FROM public, anon, authenticated;
GRANT SELECT ON public.device_registrations TO authenticated;
DROP POLICY IF EXISTS device_read ON public.device_registrations;
CREATE POLICY device_read ON public.device_registrations FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR private.has_capability('ver_auditoria'));

CREATE OR REPLACE FUNCTION public.record_field_event(
  p_client_event_id uuid, p_device_id text, p_event_type text,
  p_entity_type text, p_entity_id uuid, p_payload jsonb,
  p_occurred_at timestamptz, p_base_version integer,
  p_ui_elapsed_ms integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid(); v_role text; v_scopes text[]; v_route_id uuid; v_stop_id uuid;
  v_route public.roteiros_diarios%rowtype; v_prev public.operational_events%rowtype;
  v_event_id uuid; v_status public.event_status := 'confirmed'; v_stop_status public.stop_status;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('http',401,'code','unauthenticated'); END IF;
  SELECT papel::text, COALESCE(escopos,'{}'::text[]) INTO v_role, v_scopes FROM public.perfis_usuarios WHERE id=v_uid AND ativo;
  IF v_role IS NULL THEN RETURN jsonb_build_object('http',403,'code','profile_inactive'); END IF;
  IF p_client_event_id IS NULL OR p_device_id IS NULL OR btrim(p_device_id) = '' OR p_entity_id IS NULL OR p_occurred_at IS NULL THEN RETURN jsonb_build_object('http',422,'code','missing_fields'); END IF;
  IF p_event_type NOT IN ('start_route','arrived','checkin','checkout','collected','delivered','exception','inspected') THEN RETURN jsonb_build_object('http',422,'code','invalid_event_type'); END IF;
  IF p_entity_type NOT IN ('route','stop') OR (p_event_type='start_route' AND p_entity_type <> 'route') OR (p_event_type<>'start_route' AND p_entity_type <> 'stop') THEN RETURN jsonb_build_object('http',422,'code','invalid_entity_shape'); END IF;
  IF p_occurred_at > now() + interval '5 minutes' THEN RETURN jsonb_build_object('http',422,'code','occurred_in_future'); END IF;
  SELECT * INTO v_prev FROM public.operational_events WHERE client_event_id=p_client_event_id;
  IF FOUND THEN
    IF v_prev.actor_id IS DISTINCT FROM v_uid THEN RETURN jsonb_build_object('http',403,'code','event_owner_mismatch'); END IF;
    RETURN jsonb_build_object('http',200,'code','duplicate','event_id',v_prev.id,'event_status',v_prev.event_status);
  END IF;
  IF p_entity_type='route' THEN v_route_id := p_entity_id; ELSE SELECT s.roteiro_id, s.id INTO v_route_id, v_stop_id FROM public.route_stops s WHERE s.id=p_entity_id; END IF;
  SELECT * INTO v_route FROM public.roteiros_diarios WHERE id=v_route_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('http',422,'code','route_invalid'); END IF;
  IF p_entity_type='stop' AND v_stop_id IS NULL THEN RETURN jsonb_build_object('http',422,'code','stop_invalid'); END IF;
  IF NOT (v_role='motorista' AND v_route.motorista_id=v_uid) AND NOT (v_role='inspetora' AND p_event_type IN ('inspected','exception')) THEN RETURN jsonb_build_object('http',403,'code','not_allowed_for_role'); END IF;
  IF p_base_version IS NOT NULL AND p_base_version < v_route.version THEN v_status := 'conflict'; END IF;
  INSERT INTO public.operational_events (client_event_id,actor_id,device_id,entity_type,entity_id,event_type,event_status,payload,base_version,occurred_at)
  VALUES (p_client_event_id,v_uid,p_device_id,p_entity_type,p_entity_id,p_event_type,v_status,COALESCE(p_payload,'{}'::jsonb),p_base_version,p_occurred_at) RETURNING id INTO v_event_id;
  INSERT INTO public.device_registrations(device_id,user_id) VALUES(p_device_id,v_uid) ON CONFLICT(device_id) DO UPDATE SET last_seen_at=now();
  IF v_status='conflict' THEN RETURN jsonb_build_object('http',409,'code','conflict','event_id',v_event_id,'server_version',v_route.version); END IF;
  IF p_event_type='start_route' THEN
    UPDATE public.roteiros_diarios SET status='en_route' WHERE id=v_route_id;
  ELSE
    v_stop_status := CASE p_event_type WHEN 'arrived' THEN 'arrived' WHEN 'checkin' THEN 'arrived' WHEN 'collected' THEN 'collected' WHEN 'delivered' THEN 'delivered' WHEN 'exception' THEN 'exception' WHEN 'inspected' THEN 'inspected' WHEN 'checkout' THEN 'closed' END;
    UPDATE public.route_stops SET status=COALESCE(v_stop_status,status), checkin_at=CASE WHEN p_event_type='checkin' THEN COALESCE(checkin_at,p_occurred_at) ELSE checkin_at END, checkout_at=CASE WHEN p_event_type='checkout' THEN COALESCE(checkout_at,p_occurred_at) ELSE checkout_at END, inspecao_ok=CASE WHEN p_event_type='inspected' AND (p_payload ? 'ok') THEN (p_payload->>'ok')::boolean ELSE inspecao_ok END, version=version+1 WHERE id=v_stop_id AND roteiro_id=v_route_id;
  END IF;
  RETURN jsonb_build_object('http',200,'code','confirmed','event_id',v_event_id);
EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_prev FROM public.operational_events WHERE client_event_id=p_client_event_id;
  RETURN jsonb_build_object('http',200,'code','duplicate','event_id',v_prev.id);
END $$;

REVOKE ALL ON FUNCTION public.record_field_event(uuid,text,text,text,uuid,jsonb,timestamptz,integer,integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_field_event(uuid,text,text,text,uuid,jsonb,timestamptz,integer,integer) TO authenticated;
