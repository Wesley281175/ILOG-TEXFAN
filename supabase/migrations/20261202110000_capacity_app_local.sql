-- Migration 11 — slots internos de capacidade. Preparada localmente; NÃO APLICAR sem revisão do schema e autorização.
-- A origem é definida no servidor. Nunca aceitar data_origin do cliente.
ALTER TABLE public.capacity_slots ADD COLUMN IF NOT EXISTS data_origin text;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.capacity_slots WHERE data_origin IS NULL) THEN
    RAISE EXCEPTION 'capacity_slots_origin_backfill_required';
  END IF;
END $$;
ALTER TABLE public.capacity_slots ADD CONSTRAINT capacity_slots_origin_check
  CHECK (data_origin IN ('sisplan_api','contingencia','demo','app_local'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.capacity_slots WHERE data_origin IS NULL) THEN
    RAISE EXCEPTION 'capacity_slots_origin_backfill_required';
  END IF;
END $$;

ALTER TABLE public.capacity_slots ALTER COLUMN data_origin SET DEFAULT 'app_local';
CREATE UNIQUE INDEX IF NOT EXISTS capacity_slots_origin_key
  ON public.capacity_slots (data_origin, entidade_id, effective_date, turno, servico, produto, complexidade);

CREATE OR REPLACE FUNCTION public.upsert_capacity_slot(
  p_entidade_id uuid, p_effective_date date, p_turno text, p_servico text,
  p_produto text, p_complexidade text, p_nominal_pcs integer,
  p_effective_pcs integer, p_effective_hours numeric
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT private.has_capability('editar_planejamento') THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;
  INSERT INTO public.capacity_slots
    (entidade_id,effective_date,turno,servico,produto,complexidade,nominal_pcs,effective_pcs,effective_hours,data_origin)
  VALUES
    (p_entidade_id,p_effective_date,p_turno,p_servico,p_produto,p_complexidade,p_nominal_pcs,p_effective_pcs,p_effective_hours,'app_local')
  ON CONFLICT (data_origin, entidade_id, effective_date, turno, servico, produto, complexidade)
  DO UPDATE SET nominal_pcs=excluded.nominal_pcs,effective_pcs=excluded.effective_pcs,
    effective_hours=excluded.effective_hours
  RETURNING id INTO v_id;
  PERFORM private.write_audit('capacity_slot_upserted','capacity_slots',v_id::text,
    jsonb_build_object('data_origin','app_local'));
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.upsert_capacity_slot(uuid,date,text,text,text,text,integer,integer,numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.upsert_capacity_slot(uuid,date,text,text,text,text,integer,integer,numeric) TO authenticated;
