-- Laith may correct a container's size/type too.
--
-- 20261201120000 and 20261201130000 gave Laith (username `laith`)
-- edit_container_number, edit_shipping_line and cancel_inspection. A wrong
-- size at gate-in is the same kind of mistake, so this adds:
--
--   edit_container_type  Correct the size/type (e.g. 20GP to 40HC) of a
--                        container in the caller's own yard, while it is in
--                        the yard on its only visit. Through
--                        admin_edit_container, like the number and line:
--                        reason required, the yard's port data follows, logged.
--
-- The three edit grants are independent and combine in one save. Times,
-- drivers, trucks, slots, fees and port dates stay admin-only. No trigger
-- changes: admin_edit_container writes the type as its owner.

ALTER TABLE public.user_permissions
  DROP CONSTRAINT IF EXISTS user_permissions_permission_check;
ALTER TABLE public.user_permissions
  ADD CONSTRAINT user_permissions_permission_check
  CHECK (permission IN ('edit_container_number', 'edit_shipping_line', 'edit_container_type',
                        'cancel_inspection'));

-- Body as 20261201130000 left it, with edit_container_type added to the
-- granted fields.
CREATE OR REPLACE FUNCTION public.admin_edit_container(_visit_id uuid, _changes jsonb, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _visit    public.container_visits%ROWTYPE;
  _cont     public.containers%ROWTYPE;
  _key      text;
  _log      jsonb := '[]'::jsonb;
  _allowed  text[] := ARRAY[
    -- the container itself
    'container_number', 'shipping_line', 'container_type',
    -- this visit, gate-in side
    'driver_name', 'truck_number', 'gate_in_time', 'yard_block', 'yard_row',
    -- this visit, gate-out side
    'gate_out_driver_name', 'gate_out_truck_number', 'gate_out_time', 'seal_number', 'fees',
    -- this visit's demurrage snapshot, taken from the port list at gate-in
    'port_arrival_date', 'free_days'
  ];
  _new_number text;
  _new_line   text;
  _new_type   text;
  _txt        text;
  _ts         timestamptz;
  _num        numeric;
  _clash      record;
  _date       date;
  _granted    text[] := ARRAY[]::text[];
BEGIN
  IF length(btrim(coalesce(_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'A reason is required for every correction.' USING ERRCODE = 'check_violation';
  END IF;
  IF _changes IS NULL OR jsonb_typeof(_changes) <> 'object' OR _changes = '{}'::jsonb THEN
    RAISE EXCEPTION 'Nothing to change.' USING ERRCODE = 'check_violation';
  END IF;
  FOR _key IN SELECT jsonb_object_keys(_changes) LOOP
    IF NOT _key = ANY (_allowed) THEN
      RAISE EXCEPTION '"%" cannot be edited here.', _key USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  SELECT * INTO _visit FROM public.container_visits WHERE id = _visit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Visit not found.' USING ERRCODE = 'no_data_found';
  END IF;
  -- A yard admin may edit anything here. An account granted any of
  -- edit_container_number, edit_shipping_line and edit_container_type may
  -- correct those fields alone, in its own yard, while the container is in the
  -- yard on its only visit: a gated-out trip keeps its printed tickets and
  -- settled demurrage, and the container row is shared with every earlier
  -- trip, so both go to an admin.
  IF NOT (private.is_super_admin(auth.uid()) OR private.is_yard_admin(auth.uid(), _visit.yard_id)) THEN
    IF private.has_permission(auth.uid(), 'edit_container_number') THEN
      _granted := array_append(_granted, 'container_number');
    END IF;
    IF private.has_permission(auth.uid(), 'edit_shipping_line') THEN
      _granted := array_append(_granted, 'shipping_line');
    END IF;
    IF private.has_permission(auth.uid(), 'edit_container_type') THEN
      _granted := array_append(_granted, 'container_type');
    END IF;
    IF cardinality(_granted) = 0 THEN
      RAISE EXCEPTION 'Only a yard admin can edit container records.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(_changes) AS k WHERE NOT k = ANY (_granted)) THEN
      RAISE EXCEPTION 'You can correct only: %. Ask a yard admin for any other change.',
        (SELECT string_agg(CASE g WHEN 'container_number' THEN 'container number'
                                  WHEN 'shipping_line'    THEN 'shipping line'
                                  ELSE 'size/type' END, ', ' ORDER BY n)
           FROM unnest(_granted) WITH ORDINALITY AS t(g, n))
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF _visit.yard_id IS DISTINCT FROM private.current_yard_id() THEN
      RAISE EXCEPTION 'You can correct containers in your own yard only.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF _visit.gate_out_time IS NOT NULL THEN
      RAISE EXCEPTION 'This container has gated out. Ask a yard admin to correct it.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF EXISTS (SELECT 1 FROM public.container_visits
                WHERE container_id = _visit.container_id AND id <> _visit.id) THEN
      RAISE EXCEPTION 'This container has earlier visits on file. Ask a yard admin to correct it.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  SELECT * INTO _cont FROM public.containers WHERE id = _visit.container_id FOR UPDATE;

  -- The container row is shared by every yard the box has visited, and a new
  -- number is cascaded into the inspections, port data, payments and log of
  -- every yard. A yard admin may change it only when all of that is theirs.
  IF _changes ?| ARRAY['container_number', 'shipping_line', 'container_type']
     AND NOT private.is_super_admin(auth.uid())
     AND private.container_in_other_yards(_cont.id, _cont.container_number, _visit.yard_id) THEN
    RAISE EXCEPTION 'This container also has records in another yard. Ask a super admin to correct its number, line or type.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ── the container ──────────────────────────────────────────────────────
  IF _changes ? 'container_number' THEN
    _new_number := upper(coalesce(public.clean_text(_changes -> 'container_number'), ''));
    IF _new_number !~ '^[A-Z]{4}[0-9]{7}$' THEN
      RAISE EXCEPTION 'Invalid container number "%". Expected 4 letters followed by 7 digits, e.g. MSKU1234567.', _new_number
        USING ERRCODE = 'check_violation';
    END IF;
    IF _new_number IS DISTINCT FROM _cont.container_number THEN
      SELECT c.id, (v.id IS NOT NULL) AS in_yard INTO _clash
        FROM public.containers c
        LEFT JOIN public.container_visits v ON v.container_id = c.id AND v.gate_out_time IS NULL
       WHERE c.container_number = _new_number
       LIMIT 1;
      IF FOUND THEN
        RAISE EXCEPTION '% already exists (%). Two records cannot share a number.', _new_number,
          CASE WHEN _clash.in_yard THEN 'in yard' ELSE 'gated out' END
          USING ERRCODE = 'unique_violation';
      END IF;
      IF EXISTS (SELECT 1 FROM public.container_port_data WHERE container_number = _cont.container_number)
         AND EXISTS (SELECT 1 FROM public.container_port_data WHERE container_number = _new_number) THEN
        RAISE EXCEPTION 'Port data exists under both % and %. Delete the wrong port record first.',
          _cont.container_number, _new_number USING ERRCODE = 'unique_violation';
      END IF;
      -- Tells the guard triggers this rename comes from here, checked above,
      -- and not from a direct write to the tables.
      PERFORM set_config('app.container_number_edit', 'on', true);
      PERFORM public.cascade_container_number(_cont.id, _cont.container_number, _new_number);
      PERFORM set_config('app.container_number_edit', 'off', true);
      _log := _log || jsonb_build_object('field', 'container_number', 'from', _cont.container_number, 'to', _new_number);
      _cont.container_number := _new_number;
    END IF;
  END IF;

  IF _changes ? 'shipping_line' THEN
    _new_line := public.clean_text(_changes -> 'shipping_line');
    IF _new_line IS NULL OR NOT EXISTS (SELECT 1 FROM public.shipping_lines WHERE code = _new_line) THEN
      RAISE EXCEPTION 'Unknown shipping line "%".', coalesce(_new_line, '') USING ERRCODE = 'check_violation';
    END IF;
    IF _new_line IS DISTINCT FROM _cont.shipping_line THEN
      _log := _log || jsonb_build_object('field', 'shipping_line', 'from', _cont.shipping_line, 'to', _new_line);
      UPDATE public.containers SET shipping_line = _new_line, updated_at = now() WHERE id = _cont.id;
      -- Port data carries its own copy of the line for demurrage; keep it in step.
      UPDATE public.container_port_data SET shipping_line = _new_line, updated_at = now()
       WHERE container_number = _cont.container_number AND yard_id = _visit.yard_id;
    END IF;
  END IF;

  IF _changes ? 'container_type' THEN
    _new_type := upper(coalesce(public.clean_text(_changes -> 'container_type'), ''));
    IF _new_type !~ '^(20|40|45)(GP|HC|RF|RH|FR|OT|TK|FT)$' THEN
      RAISE EXCEPTION 'Unknown container type "%".', _new_type USING ERRCODE = 'check_violation';
    END IF;
    IF _new_type IS DISTINCT FROM _cont.container_type THEN
      _log := _log || jsonb_build_object('field', 'container_type', 'from', _cont.container_type, 'to', _new_type);
      UPDATE public.containers SET container_type = _new_type, updated_at = now() WHERE id = _cont.id;
      UPDATE public.container_port_data SET container_type = _new_type, updated_at = now()
       WHERE container_number = _cont.container_number AND yard_id = _visit.yard_id;
    END IF;
  END IF;

  -- ── the visit: free-text fields ────────────────────────────────────────
  FOREACH _key IN ARRAY ARRAY['driver_name', 'truck_number', 'yard_block', 'yard_row',
                              'gate_out_driver_name', 'gate_out_truck_number', 'seal_number'] LOOP
    CONTINUE WHEN NOT _changes ? _key;
    _txt := public.clean_text(_changes -> _key);
    IF _key IN ('truck_number', 'gate_out_truck_number', 'seal_number', 'yard_block', 'yard_row') THEN
      _txt := upper(_txt);
    END IF;
    IF _key IN ('driver_name', 'truck_number') AND _txt IS NULL THEN
      RAISE EXCEPTION 'The gate-in driver and truck cannot be blank.' USING ERRCODE = 'check_violation';
    END IF;
    IF _key IN ('gate_out_driver_name', 'gate_out_truck_number', 'seal_number')
       AND _visit.gate_out_time IS NULL AND _txt IS NOT NULL THEN
      RAISE EXCEPTION 'This container has not gated out, so it has no gate-out details to correct.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF _txt IS DISTINCT FROM (to_jsonb(_visit) ->> _key) THEN
      _log := _log || jsonb_build_object('field', _key, 'from', to_jsonb(_visit) ->> _key, 'to', _txt);
      EXECUTE format('UPDATE public.container_visits SET %I = $1, updated_at = now() WHERE id = $2', _key)
        USING _txt, _visit.id;
    END IF;
  END LOOP;

  -- ── the visit: times and fees ──────────────────────────────────────────
  IF _changes ? 'gate_in_time' THEN
    _ts := (_changes ->> 'gate_in_time')::timestamptz;
    IF _ts IS NULL OR _ts > now() THEN
      RAISE EXCEPTION 'The gate-in time must be set and cannot be in the future.' USING ERRCODE = 'check_violation';
    END IF;
    IF _visit.gate_out_time IS NOT NULL AND _ts >= _visit.gate_out_time
       AND NOT _changes ? 'gate_out_time' THEN
      RAISE EXCEPTION 'The gate-in time must be before the gate-out time.' USING ERRCODE = 'check_violation';
    END IF;
    IF _ts IS DISTINCT FROM _visit.gate_in_time THEN
      _log := _log || jsonb_build_object('field', 'gate_in_time', 'from', _visit.gate_in_time, 'to', _ts);
      UPDATE public.container_visits SET gate_in_time = _ts, updated_at = now() WHERE id = _visit.id;
      _visit.gate_in_time := _ts;
    END IF;
  END IF;

  IF _changes ? 'gate_out_time' THEN
    IF _visit.gate_out_time IS NULL THEN
      RAISE EXCEPTION 'This container has not gated out. Use Gate Out to release it.' USING ERRCODE = 'check_violation';
    END IF;
    _ts := (_changes ->> 'gate_out_time')::timestamptz;
    IF _ts IS NULL OR _ts > now() OR _ts <= _visit.gate_in_time THEN
      RAISE EXCEPTION 'The gate-out time must be after the gate-in time and not in the future.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF _ts IS DISTINCT FROM _visit.gate_out_time THEN
      _log := _log || jsonb_build_object('field', 'gate_out_time', 'from', _visit.gate_out_time, 'to', _ts);
      UPDATE public.container_visits SET gate_out_time = _ts, updated_at = now() WHERE id = _visit.id;
    END IF;
  END IF;

  IF _changes ? 'fees' THEN
    IF _visit.gate_out_time IS NULL THEN
      RAISE EXCEPTION 'Gate-out fees can only be corrected after the container has gated out.'
        USING ERRCODE = 'check_violation';
    END IF;
    _num := round((_changes ->> 'fees')::numeric, 3);
    IF _num IS NULL OR _num < 0 THEN
      RAISE EXCEPTION 'Fees must be zero or more.' USING ERRCODE = 'check_violation';
    END IF;
    IF _num IS DISTINCT FROM _visit.fees THEN
      _log := _log || jsonb_build_object('field', 'fees', 'from', _visit.fees, 'to', _num);
      UPDATE public.container_visits SET fees = _num, updated_at = now() WHERE id = _visit.id;
    END IF;
  END IF;

  -- ── the visit: port arrival and free days ──────────────────────────────
  -- The trip's snapshot of the line's port list. Correcting it doesn't touch a
  -- payment already collected; the log keeps the before and after.
  IF _changes ? 'port_arrival_date' THEN
    _date := nullif(_changes ->> 'port_arrival_date', '')::date;
    IF _date IS NULL OR _date > (now() AT TIME ZONE 'Asia/Amman')::date THEN
      RAISE EXCEPTION 'The port arrival date must be set and cannot be in the future.' USING ERRCODE = 'check_violation';
    END IF;
    IF _date > (_visit.gate_in_time AT TIME ZONE 'Asia/Amman')::date THEN
      RAISE EXCEPTION 'The port arrival date cannot be after the gate-in date.' USING ERRCODE = 'check_violation';
    END IF;
    IF _date IS DISTINCT FROM _visit.port_arrival_date THEN
      _log := _log || jsonb_build_object('field', 'port_arrival_date', 'from', _visit.port_arrival_date, 'to', _date);
      UPDATE public.container_visits SET port_arrival_date = _date, updated_at = now() WHERE id = _visit.id;
    END IF;
  END IF;

  IF _changes ? 'free_days' THEN
    _num := (_changes ->> 'free_days')::numeric;
    IF _num IS NULL OR _num < 0 OR _num > 365 OR _num <> trunc(_num) THEN
      RAISE EXCEPTION 'Free days must be a whole number from 0 to 365.' USING ERRCODE = 'check_violation';
    END IF;
    IF _num::int IS DISTINCT FROM _visit.free_days THEN
      _log := _log || jsonb_build_object('field', 'free_days', 'from', _visit.free_days, 'to', _num::int);
      UPDATE public.container_visits SET free_days = _num::int, updated_at = now() WHERE id = _visit.id;
    END IF;
  END IF;

  IF jsonb_array_length(_log) = 0 THEN
    RAISE EXCEPTION 'Nothing changed — every value is already what you entered.' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.activity_log (user_id, yard_id, action, container_id, container_number, shift, occurred_at, metadata)
  VALUES (auth.uid(), _visit.yard_id, 'container_edited', _visit.id, _cont.container_number,
          public.current_work_shift(), now(),
          jsonb_build_object('changes', _log, 'reason', btrim(_reason), 'visit_id', _visit.id));

  RETURN _log;
END;
$function$;

INSERT INTO public.user_permissions (user_id, permission)
SELECT user_id, 'edit_container_type'
  FROM public.profiles
 WHERE username = 'laith'
ON CONFLICT (user_id, permission) DO NOTHING;
