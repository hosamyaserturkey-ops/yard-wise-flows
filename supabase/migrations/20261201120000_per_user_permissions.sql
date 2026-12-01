-- Per-user permissions: one account gets one admin task without becoming an
-- admin.
--
-- Laith (username `laith`, a gate operator) needs to correct container numbers
-- and cancel mistaken inspections. Both were yard-admin only, and making him an
-- admin would also hand him bookings, accounting, users, deletes and every
-- other correction. Instead public.user_permissions names the extra things an
-- account may do:
--
--   edit_container_number  Correct the number of a container in the caller's
--                          own yard, while it is in the yard on its only visit.
--                          Through admin_edit_container: number only, reason
--                          required, cascaded and logged exactly like an
--                          admin's correction.
--   cancel_inspection      Cancel an approved inspection in the caller's own
--                          yard. Through the new cancel_inspection(): reason
--                          required, logged.
--
-- The guard triggers on containers and inspector_checks let a grant holder
-- through only from inside those functions (a transaction-local setting they
-- turn on around the write), so a grant never opens a direct table write.
--
-- cancel_inspection() is also the admins' path now: the app used to update
-- inspector_checks directly and write the log row from the browser. The rules
-- for admins are unchanged, and the log row now lands in the same transaction.
--
-- Nobody can write grants through the API. A super admin adds or removes them
-- in the SQL editor:
--
--   INSERT INTO public.user_permissions (user_id, permission)
--   SELECT user_id, 'cancel_inspection' FROM public.profiles WHERE username = '<name>';
--
--   DELETE FROM public.user_permissions
--    WHERE permission = 'cancel_inspection'
--      AND user_id = (SELECT user_id FROM public.profiles WHERE username = '<name>');

-- ── 1. The grants ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_permissions (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission text NOT NULL
             CONSTRAINT user_permissions_permission_check
             CHECK (permission IN ('edit_container_number', 'cancel_inspection')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, permission)
);

ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;

-- Read-only through the API; there are no write policies either.
REVOKE ALL ON public.user_permissions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_permissions TO authenticated;

-- An account reads its own grants (the app shows the matching buttons); a
-- super admin reads everyone's.
DROP POLICY IF EXISTS user_permissions_select ON public.user_permissions;
CREATE POLICY user_permissions_select ON public.user_permissions
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_super_admin((SELECT auth.uid())))
  );

-- Only the SECURITY DEFINER functions below call this, as their owner.
CREATE OR REPLACE FUNCTION private.has_permission(_uid uuid, _permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_permissions
     WHERE user_id = _uid AND permission = _permission
  );
$function$;
REVOKE ALL ON FUNCTION private.has_permission(uuid, text) FROM PUBLIC, anon, authenticated;

-- ── 2. admin_edit_container: a number-only path for edit_container_number ──
-- Body as it stands in production (20261011120000), with the grant branch
-- after the admin check and the setting around the cascade.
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
  -- A yard admin may edit anything here. An account granted
  -- edit_container_number may correct the number alone, in its own yard, while
  -- the container is in the yard on its only visit: a gated-out trip keeps its
  -- printed tickets and settled demurrage, and a number shared with an earlier
  -- trip may be the right number for that trip, so both go to an admin.
  IF NOT (private.is_super_admin(auth.uid()) OR private.is_yard_admin(auth.uid(), _visit.yard_id)) THEN
    IF NOT private.has_permission(auth.uid(), 'edit_container_number') THEN
      RAISE EXCEPTION 'Only a yard admin can edit container records.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(_changes) AS k WHERE k <> 'container_number') THEN
      RAISE EXCEPTION 'You can correct the container number only. Ask a yard admin for any other change.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF _visit.yard_id IS DISTINCT FROM private.current_yard_id() THEN
      RAISE EXCEPTION 'You can correct containers in your own yard only.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF _visit.gate_out_time IS NOT NULL THEN
      RAISE EXCEPTION 'This container has gated out. Ask a yard admin to correct its number.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF EXISTS (SELECT 1 FROM public.container_visits
                WHERE container_id = _visit.container_id AND id <> _visit.id) THEN
      RAISE EXCEPTION 'This container has earlier visits on file. Ask a yard admin to correct its number.'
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

-- ── 3. Guard triggers ──────────────────────────────────────────────────────
-- containers: the number still changes only for an admin, or for a
-- edit_container_number grant inside admin_edit_container.
CREATE OR REPLACE FUNCTION public.containers_guard_number_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.container_number IS DISTINCT FROM OLD.container_number THEN
    IF NOT (private.is_super_admin(auth.uid())
            OR EXISTS (SELECT 1 FROM public.user_roles
                        WHERE user_id = auth.uid() AND role = 'admin')
            OR (current_setting('app.container_number_edit', true) = 'on'
                AND private.has_permission(auth.uid(), 'edit_container_number')))
    THEN
      RAISE EXCEPTION 'Only a yard admin can change a container number.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- inspector_checks: besides an admin, a grant holder may move the number
-- (inside admin_edit_container) or cancel an approval in their own yard
-- (inside cancel_inspection), and change nothing else that is guarded.
CREATE OR REPLACE FUNCTION public.inspector_checks_guard_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  is_admin boolean;
  others_unchanged boolean;
BEGIN
  IF (NEW.status           IS DISTINCT FROM OLD.status)
  OR (NEW.grade            IS DISTINCT FROM OLD.grade)
  OR (NEW.container_number IS DISTINCT FROM OLD.container_number)
  OR (NEW.container_type   IS DISTINCT FROM OLD.container_type)
  OR (NEW.yard_id          IS DISTINCT FROM OLD.yard_id)
  OR (NEW.inspector_id     IS DISTINCT FROM OLD.inspector_id)
  THEN
    is_admin := private.is_super_admin(auth.uid())
             OR private.is_yard_admin(auth.uid(), OLD.yard_id);
    IF NOT is_admin THEN
      others_unchanged := NEW.grade          IS NOT DISTINCT FROM OLD.grade
                      AND NEW.container_type IS NOT DISTINCT FROM OLD.container_type
                      AND NEW.yard_id        IS NOT DISTINCT FROM OLD.yard_id
                      AND NEW.inspector_id   IS NOT DISTINCT FROM OLD.inspector_id;
      IF NOT (
        -- admin_edit_container renaming for an edit_container_number grant
        (current_setting('app.container_number_edit', true) = 'on'
         AND private.has_permission(auth.uid(), 'edit_container_number')
         AND others_unchanged
         AND NEW.status IS NOT DISTINCT FROM OLD.status)
        OR
        -- cancel_inspection voiding an approval for a cancel_inspection grant
        (current_setting('app.inspection_cancel', true) = 'on'
         AND private.has_permission(auth.uid(), 'cancel_inspection')
         AND others_unchanged
         AND NEW.container_number IS NOT DISTINCT FROM OLD.container_number
         AND OLD.status = 'approved' AND NEW.status = 'cancelled'
         AND OLD.yard_id = private.current_yard_id())
      ) THEN
        RAISE EXCEPTION
          'Only a yard admin can change an inspection''s status, grade, container number or type.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
  END IF;

  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    NEW.cancelled_by := auth.uid();
    NEW.cancelled_at := now();
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

-- ── 4. cancel_inspection ───────────────────────────────────────────────────
-- Void an approved inspection: the row, its photos and audit trail stay, and
-- status = 'cancelled' drops it from the Awaiting Gate-In queue, the gate-in
-- badge and has_approved_inspection_for_trip at once.
CREATE OR REPLACE FUNCTION public.cancel_inspection(_check_id uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _check public.inspector_checks%ROWTYPE;
  _uid   uuid := auth.uid();
  _yard  uuid;
BEGIN
  IF length(btrim(coalesce(_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'A reason is required to cancel an inspection.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO _check FROM public.inspector_checks WHERE id = _check_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inspection not found.' USING ERRCODE = 'no_data_found';
  END IF;

  -- Who could cancel before (super admin, or an admin of the check's yard),
  -- plus a cancel_inspection grant in its own yard.
  IF NOT (private.is_super_admin(_uid)
          OR (_check.yard_id IS NOT NULL AND private.is_yard_admin(_uid, _check.yard_id))
          OR (_check.yard_id IS NOT NULL
              AND _check.yard_id = private.current_yard_id()
              AND private.has_permission(_uid, 'cancel_inspection')))
  THEN
    RAISE EXCEPTION 'Only a yard admin can cancel an inspection.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF _check.status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'This inspection is no longer approved — it may already have been cancelled.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- The guard trigger stamps cancelled_by and cancelled_at.
  PERFORM set_config('app.inspection_cancel', 'on', true);
  UPDATE public.inspector_checks
     SET status = 'cancelled', cancel_reason = btrim(_reason)
   WHERE id = _check_id;
  PERFORM set_config('app.inspection_cancel', 'off', true);

  -- Old checks may have no yard; a super admin's own yard stands in, and with
  -- neither there is no yard to file the log row under.
  _yard := coalesce(_check.yard_id, private.current_yard_id());
  IF _yard IS NOT NULL THEN
    INSERT INTO public.activity_log (user_id, yard_id, action, container_number, shift, occurred_at, metadata)
    VALUES (_uid, _yard, 'inspection_cancelled', _check.container_number,
            public.current_work_shift(), now(),
            jsonb_build_object('check_id', _check.id, 'reason', btrim(_reason)));
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_inspection(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_inspection(uuid, text) TO authenticated;

-- ── 5. Laith's grants ──────────────────────────────────────────────────────
INSERT INTO public.user_permissions (user_id, permission)
SELECT p.user_id, perm
  FROM public.profiles p
 CROSS JOIN unnest(ARRAY['edit_container_number', 'cancel_inspection']) AS perm
 WHERE p.username = 'laith'
ON CONFLICT (user_id, permission) DO NOTHING;
