-- Check: per-user permissions (20261201120000_per_user_permissions.sql,
-- 20261201130000_grant_edit_shipping_line.sql and
-- 20261201140000_grant_edit_container_type.sql).
--
-- An account granted edit_container_number corrects a container's number, one
-- granted edit_shipping_line its line, one granted edit_container_type its
-- size/type, and one granted cancel_inspection cancels an approved inspection,
-- in its own yard only, through admin_edit_container and cancel_inspection
-- only. Admins keep exactly what they had, and nobody else gains anything.
--
-- Run it as the postgres role once that migration is applied: paste it into
-- the Supabase SQL editor, or
--
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/checks/user_permissions.sql
--
-- It writes throwaway yards, accounts, containers and inspections inside one
-- transaction and rolls all of it back. It acts as each account the way
-- PostgREST does (role authenticated plus the JWT claims), stops with an
-- exception at the first wrong result, and otherwise ends with the notice
-- "user permissions: all checks passed".
--
-- Accounts: super admin, admin A, granted gate operator A (number and cancel
-- grants), line-granted gate operator A (line grant, later the number and
-- size grants too), size-granted gate operator A (size grant only), plain gate
-- operator A, inspector A.
--
-- Containers, written as postgres (one visit each unless noted):
--   C1  yard A, in yard; inspection and port data under its number
--   C2  yard A, gated out
--   C3  yard A, in yard, with an earlier visit on file
--   C4  yard B, in yard
--   C5  yard A, in yard (the admin renames this one)
--   C6  yard A, in yard, with port data (the line-granted operator's)
--   C7  yard A, in yard, with port data (the size-granted operator's)
-- Inspections, approved unless noted:
--   I2, I4  yard A      I3  yard B      I5  yard A, pending

BEGIN;

CREATE FUNCTION pg_temp.make_user(_tag text, _name text, _role public.app_role, _yard uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _uid uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  VALUES (_uid, 'authenticated', 'authenticated', 'zz-' || _name || '-' || _tag || '@example.invalid', '{}',
          '{"provider": "email", "providers": ["email"]}', now(), now());
  DELETE FROM public.user_roles WHERE user_id = _uid;
  DELETE FROM public.profiles WHERE user_id = _uid;
  INSERT INTO public.profiles (user_id, full_name, username, role, yard_id)
  VALUES (_uid, 'Permissions check ' || _name, 'zz_' || _name || '_' || _tag, _role, _yard);
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, _role);
  RETURN _uid;
END $$;

-- A container with one visit in _yard, open unless _out.
CREATE FUNCTION pg_temp.make_container(_number text, _yard uuid, _by uuid, _out boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _cid uuid; _vid uuid;
BEGIN
  INSERT INTO public.containers (container_number, container_type, shipping_line)
  VALUES (_number, '20GP', 'WOM') RETURNING id INTO _cid;
  INSERT INTO public.container_visits (container_id, yard_id, gate_in_time, gate_out_time, status, created_by, driver_name, truck_number)
  VALUES (_cid, _yard, now() - interval '3 days',
          CASE WHEN _out THEN now() - interval '1 day' END,
          CASE WHEN _out THEN 'out' ELSE 'in-yard' END, _by, 'CHECK DRIVER', 'CHK1')
  RETURNING id INTO _vid;
  RETURN _vid;
END $$;

CREATE FUNCTION pg_temp.make_check(_number text, _yard uuid, _inspector uuid, _status text DEFAULT 'approved')
RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.inspector_checks (container_number, grade, status, inspector_id, yard_id)
  VALUES (_number, 'A', _status, _inspector, _yard) RETURNING id;
$$;

CREATE FUNCTION pg_temp.act_as(_uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', _uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
END $$;

CREATE FUNCTION pg_temp.act_as_postgres() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
END $$;

-- The statement must be refused for lack of privilege, or reach no row.
CREATE FUNCTION pg_temp.expect_refused(_case text, _sql text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _n bigint;
BEGIN
  BEGIN
    EXECUTE _sql;
    GET DIAGNOSTICS _n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'ok: % (refused: %)', _case, SQLERRM;
    RETURN;
  END;
  IF _n > 0 THEN
    RAISE EXCEPTION 'FAIL %: % row(s) written', _case, _n;
  END IF;
  RAISE NOTICE 'ok: % (no row reachable)', _case;
END $$;

-- The statement must fail with this SQLSTATE.
CREATE FUNCTION pg_temp.expect_error(_case text, _sql text, _state text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = _state THEN
      RAISE NOTICE 'ok: % (%)', _case, SQLERRM;
      RETURN;
    END IF;
    RAISE EXCEPTION 'FAIL %: expected %, got % (%)', _case, _state, SQLSTATE, SQLERRM;
  END;
  RAISE EXCEPTION 'FAIL %: it succeeded', _case;
END $$;

-- The statement must succeed and touch exactly _want rows.
CREATE FUNCTION pg_temp.expect_written(_case text, _sql text, _want bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _n bigint;
BEGIN
  BEGIN
    EXECUTE _sql;
    GET DIAGNOSTICS _n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'FAIL %: % (%)', _case, SQLERRM, SQLSTATE;
  END;
  IF _n IS DISTINCT FROM _want THEN
    RAISE EXCEPTION 'FAIL %: expected % row(s), got %', _case, _want, _n;
  END IF;
  RAISE NOTICE 'ok: %', _case;
END $$;

CREATE FUNCTION pg_temp.rename(_visit uuid, _changes jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.admin_edit_container(%L, %L::jsonb, %L)', _visit, _changes, 'typed wrong at gate-in');
$$;

CREATE FUNCTION pg_temp.cancel(_check uuid, _reason text DEFAULT 'wrong container number') RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.cancel_inspection(%L, %L)', _check, _reason);
$$;

DO $check$
DECLARE
  _tag    text := substr(md5(random()::text), 1, 6);
  _d      text := lpad((floor(random() * 9000000) + 1000000)::int::text, 7, '0');
  _yard_a uuid := gen_random_uuid();
  _yard_b uuid := gen_random_uuid();
  _n1 text := 'QZUA' || _d;  _n1x text := 'QZUX' || _d;
  _n2 text := 'QZUB' || _d;  _n3 text := 'QZUC' || _d;
  _n4 text := 'QZUD' || _d;  _n5 text := 'QZUE' || _d;  _n5x text := 'QZUY' || _d;
  _n6 text := 'QZUF' || _d;  _n6x text := 'QZUZ' || _d;  _n6y text := 'QZUW' || _d;
  _n7 text := 'QZUG' || _d;
  _super uuid; _admin_a uuid; _granted uuid; _liner uuid; _sizer uuid; _op_a uuid; _insp_a uuid;
  _v1 uuid; _v2 uuid; _v3 uuid; _v4 uuid; _v5 uuid; _v6 uuid; _v7 uuid; _c3 uuid;
  _i1 uuid; _i2 uuid; _i3 uuid; _i4 uuid; _i5 uuid;
  _row record;
  _n bigint;
BEGIN
  -- ── Setup, as postgres ────────────────────────────────────────────────────
  INSERT INTO public.yards (id, name, code, created_by, kind) VALUES
    (_yard_a, 'Permissions check A ' || _tag, 'ZUA' || _tag, gen_random_uuid(), 'container'),
    (_yard_b, 'Permissions check B ' || _tag, 'ZUB' || _tag, gen_random_uuid(), 'container');

  _super   := pg_temp.make_user(_tag, 'super',   'super_admin', _yard_a);
  _admin_a := pg_temp.make_user(_tag, 'admin',   'admin',       _yard_a);
  _granted := pg_temp.make_user(_tag, 'granted', 'user',        _yard_a);
  _liner   := pg_temp.make_user(_tag, 'liner',   'user',        _yard_a);
  _sizer   := pg_temp.make_user(_tag, 'sizer',   'user',        _yard_a);
  _op_a    := pg_temp.make_user(_tag, 'op_a',    'user',        _yard_a);
  _insp_a  := pg_temp.make_user(_tag, 'insp',    'inspector',   _yard_a);

  INSERT INTO public.user_permissions (user_id, permission) VALUES
    (_granted, 'edit_container_number'), (_granted, 'cancel_inspection'),
    (_liner, 'edit_shipping_line'),
    (_sizer, 'edit_container_type');

  _v1 := pg_temp.make_container(_n1, _yard_a, _op_a);
  _v2 := pg_temp.make_container(_n2, _yard_a, _op_a, true);
  _v3 := pg_temp.make_container(_n3, _yard_a, _op_a);
  SELECT container_id INTO _c3 FROM public.container_visits WHERE id = _v3;
  INSERT INTO public.container_visits (container_id, yard_id, gate_in_time, gate_out_time, status, created_by, driver_name, truck_number)
  VALUES (_c3, _yard_a, now() - interval '40 days', now() - interval '30 days', 'out', _op_a, 'CHECK DRIVER', 'CHK1');
  _v4 := pg_temp.make_container(_n4, _yard_b, _op_a);
  _v5 := pg_temp.make_container(_n5, _yard_a, _op_a);
  _v6 := pg_temp.make_container(_n6, _yard_a, _op_a);
  INSERT INTO public.container_port_data (container_number, shipping_line, port_arrival_date, free_days, daily_demurrage, yard_id)
  VALUES (_n6, 'WOM', current_date - 5, 7, 0, _yard_a);
  _v7 := pg_temp.make_container(_n7, _yard_a, _op_a);
  INSERT INTO public.container_port_data (container_number, shipping_line, container_type, port_arrival_date, free_days, daily_demurrage, yard_id)
  VALUES (_n7, 'WOM', '20GP', current_date - 5, 7, 0, _yard_a);

  _i1 := pg_temp.make_check(_n1, _yard_a, _insp_a);
  INSERT INTO public.container_port_data (container_number, shipping_line, port_arrival_date, free_days, daily_demurrage, yard_id)
  VALUES (_n1, 'WOM', current_date - 5, 7, 0, _yard_a);
  _i2 := pg_temp.make_check('QZIA' || _d, _yard_a, _insp_a);
  _i3 := pg_temp.make_check('QZIB' || _d, _yard_b, _insp_a);
  _i4 := pg_temp.make_check('QZIC' || _d, _yard_a, _insp_a);
  _i5 := pg_temp.make_check('QZID' || _d, _yard_a, _insp_a, 'pending');

  -- ── 1. Reading grants ─────────────────────────────────────────────────────
  PERFORM pg_temp.act_as(_granted);
  SELECT count(*) INTO _n FROM public.user_permissions;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL granted operator sees % of their own grants, not 2', _n; END IF;
  RAISE NOTICE 'ok: an account reads its own grants';
  PERFORM pg_temp.expect_refused('granted operator grants themselves more (insert)',
    format('INSERT INTO public.user_permissions (user_id, permission) VALUES (%L, %L)', _op_a, 'cancel_inspection'));
  PERFORM pg_temp.expect_refused('granted operator removes a grant (delete)',
    'DELETE FROM public.user_permissions');

  PERFORM pg_temp.act_as(_op_a);
  SELECT count(*) INTO _n FROM public.user_permissions;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL plain operator sees % grant row(s) of someone else', _n; END IF;
  RAISE NOTICE 'ok: an account does not see other accounts'' grants';
  PERFORM pg_temp.expect_refused('plain operator grants themselves a permission',
    format('INSERT INTO public.user_permissions (user_id, permission) VALUES (%L, %L)', _op_a, 'edit_container_number'));
  PERFORM pg_temp.expect_refused('plain operator calls private.has_permission',
    format('SELECT private.has_permission(%L, %L)', _op_a, 'cancel_inspection'));

  PERFORM pg_temp.act_as(_admin_a);
  PERFORM pg_temp.expect_refused('yard admin grants a permission',
    format('INSERT INTO public.user_permissions (user_id, permission) VALUES (%L, %L)', _op_a, 'cancel_inspection'));

  -- ── 2. edit_container_number ─────────────────────────────────────────────
  PERFORM pg_temp.act_as(_granted);
  PERFORM pg_temp.expect_written('granted operator corrects the number of a container in their yard',
    pg_temp.rename(_v1, jsonb_build_object('container_number', _n1x)), 1);

  PERFORM pg_temp.act_as_postgres();
  IF NOT EXISTS (SELECT 1 FROM public.containers WHERE container_number = _n1x)
     OR EXISTS (SELECT 1 FROM public.containers WHERE container_number = _n1) THEN
    RAISE EXCEPTION 'FAIL the container was not renamed';
  END IF;
  IF (SELECT container_number FROM public.inspector_checks WHERE id = _i1) <> _n1x THEN
    RAISE EXCEPTION 'FAIL the inspection did not follow the new number';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.container_port_data WHERE container_number = _n1x AND yard_id = _yard_a) THEN
    RAISE EXCEPTION 'FAIL the port data did not follow the new number';
  END IF;
  SELECT * INTO _row FROM public.activity_log
   WHERE action = 'container_edited' AND container_number = _n1x AND user_id = _granted;
  IF NOT FOUND OR _row.metadata ->> 'reason' <> 'typed wrong at gate-in' THEN
    RAISE EXCEPTION 'FAIL no activity log row for the correction';
  END IF;
  RAISE NOTICE 'ok: the number, inspection, port data and log all moved';

  PERFORM pg_temp.act_as(_granted);
  PERFORM pg_temp.expect_refused('granted operator changes the shipping line',
    pg_temp.rename(_v5, '{"shipping_line": "SFT"}'::jsonb));
  PERFORM pg_temp.expect_refused('granted operator changes the number and the line together',
    pg_temp.rename(_v5, jsonb_build_object('container_number', _n5x, 'shipping_line', 'SFT')));
  PERFORM pg_temp.expect_refused('granted operator changes the driver',
    pg_temp.rename(_v5, '{"driver_name": "SOMEONE"}'::jsonb));
  PERFORM pg_temp.expect_refused('granted operator renames a gated-out container',
    pg_temp.rename(_v2, jsonb_build_object('container_number', 'QZVB' || _d)));
  PERFORM pg_temp.expect_refused('granted operator renames a container with an earlier visit',
    pg_temp.rename(_v3, jsonb_build_object('container_number', 'QZVC' || _d)));
  PERFORM pg_temp.expect_refused('granted operator renames a container in another yard',
    pg_temp.rename(_v4, jsonb_build_object('container_number', 'QZVD' || _d)));
  PERFORM pg_temp.expect_refused('granted operator renames straight through the containers table',
    format('UPDATE public.containers SET container_number = %L WHERE container_number = %L', 'QZVE' || _d, _n5));
  PERFORM pg_temp.expect_refused('granted operator renames an inspection straight through the table',
    format('UPDATE public.inspector_checks SET container_number = %L WHERE id = %L', 'QZVF' || _d, _i2));

  PERFORM pg_temp.act_as(_op_a);
  PERFORM pg_temp.expect_refused('plain operator corrects a number',
    pg_temp.rename(_v5, jsonb_build_object('container_number', _n5x)));
  PERFORM pg_temp.expect_refused('plain operator renames straight through the containers table',
    format('UPDATE public.containers SET container_number = %L WHERE container_number = %L', 'QZVG' || _d, _n5));

  PERFORM pg_temp.act_as(_insp_a);
  PERFORM pg_temp.expect_refused('inspector corrects a number',
    pg_temp.rename(_v5, jsonb_build_object('container_number', _n5x)));
  PERFORM pg_temp.expect_refused('inspector corrects a line',
    pg_temp.rename(_v6, '{"shipping_line": "SFT"}'::jsonb));
  PERFORM pg_temp.act_as(_op_a);
  PERFORM pg_temp.expect_refused('plain operator corrects a line',
    pg_temp.rename(_v6, '{"shipping_line": "SFT"}'::jsonb));

  -- ── 2b. edit_shipping_line ───────────────────────────────────────────────
  PERFORM pg_temp.act_as(_liner);
  PERFORM pg_temp.expect_written('line-granted operator corrects the line of a container in their yard',
    pg_temp.rename(_v6, '{"shipping_line": "SFT"}'::jsonb), 1);

  PERFORM pg_temp.act_as_postgres();
  IF (SELECT shipping_line FROM public.containers WHERE container_number = _n6) <> 'SFT' THEN
    RAISE EXCEPTION 'FAIL the container''s line was not corrected';
  END IF;
  IF (SELECT shipping_line FROM public.container_port_data WHERE container_number = _n6 AND yard_id = _yard_a) <> 'SFT' THEN
    RAISE EXCEPTION 'FAIL the port data''s line did not follow';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.activity_log
                  WHERE action = 'container_edited' AND container_number = _n6 AND user_id = _liner) THEN
    RAISE EXCEPTION 'FAIL no activity log row for the line correction';
  END IF;
  RAISE NOTICE 'ok: the line and the port data''s line moved, and it was logged';

  PERFORM pg_temp.act_as(_liner);
  PERFORM pg_temp.expect_refused('line-granted operator corrects the number',
    pg_temp.rename(_v6, jsonb_build_object('container_number', _n6x)));
  PERFORM pg_temp.expect_refused('line-granted operator corrects the type',
    pg_temp.rename(_v6, '{"container_type": "40HC"}'::jsonb));
  PERFORM pg_temp.expect_refused('line-granted operator corrects a gated-out container''s line',
    pg_temp.rename(_v2, '{"shipping_line": "SFT"}'::jsonb));
  PERFORM pg_temp.expect_refused('line-granted operator corrects the line of a container with an earlier visit',
    pg_temp.rename(_v3, '{"shipping_line": "SFT"}'::jsonb));
  PERFORM pg_temp.expect_refused('line-granted operator corrects the line in another yard',
    pg_temp.rename(_v4, '{"shipping_line": "SFT"}'::jsonb));

  -- ── 2c. edit_container_type ──────────────────────────────────────────────
  PERFORM pg_temp.act_as(_sizer);
  PERFORM pg_temp.expect_written('size-granted operator corrects the size of a container in their yard',
    pg_temp.rename(_v7, '{"container_type": "40HC"}'::jsonb), 1);

  PERFORM pg_temp.act_as_postgres();
  IF (SELECT container_type FROM public.containers WHERE container_number = _n7) <> '40HC' THEN
    RAISE EXCEPTION 'FAIL the container''s size was not corrected';
  END IF;
  IF (SELECT container_type FROM public.container_port_data WHERE container_number = _n7 AND yard_id = _yard_a) <> '40HC' THEN
    RAISE EXCEPTION 'FAIL the port data''s size did not follow';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.activity_log
                  WHERE action = 'container_edited' AND container_number = _n7 AND user_id = _sizer) THEN
    RAISE EXCEPTION 'FAIL no activity log row for the size correction';
  END IF;
  RAISE NOTICE 'ok: the size and the port data''s size moved, and it was logged';

  PERFORM pg_temp.act_as(_sizer);
  PERFORM pg_temp.expect_refused('size-granted operator corrects the line',
    pg_temp.rename(_v7, '{"shipping_line": "SFT"}'::jsonb));
  PERFORM pg_temp.expect_refused('size-granted operator corrects the number',
    pg_temp.rename(_v7, jsonb_build_object('container_number', 'QZVH' || _d)));
  PERFORM pg_temp.expect_refused('size-granted operator corrects a gated-out container''s size',
    pg_temp.rename(_v2, '{"container_type": "40HC"}'::jsonb));
  PERFORM pg_temp.expect_refused('size-granted operator corrects the size of a container with an earlier visit',
    pg_temp.rename(_v3, '{"container_type": "40HC"}'::jsonb));
  PERFORM pg_temp.expect_refused('size-granted operator corrects the size in another yard',
    pg_temp.rename(_v4, '{"container_type": "40HC"}'::jsonb));
  PERFORM pg_temp.act_as(_op_a);
  PERFORM pg_temp.expect_refused('plain operator corrects a size',
    pg_temp.rename(_v7, '{"container_type": "20GP"}'::jsonb));

  -- Two, then all three edit grants in one save, still nothing else.
  PERFORM pg_temp.act_as_postgres();
  INSERT INTO public.user_permissions (user_id, permission) VALUES (_liner, 'edit_container_number');
  PERFORM pg_temp.act_as(_liner);
  PERFORM pg_temp.expect_written('operator with number and line grants corrects both together',
    pg_temp.rename(_v6, jsonb_build_object('container_number', _n6x, 'shipping_line', 'WOM')), 1);
  PERFORM pg_temp.expect_refused('operator with number and line grants corrects the size',
    pg_temp.rename(_v6, '{"container_type": "40HC"}'::jsonb));
  PERFORM pg_temp.act_as_postgres();
  INSERT INTO public.user_permissions (user_id, permission) VALUES (_liner, 'edit_container_type');
  PERFORM pg_temp.act_as(_liner);
  PERFORM pg_temp.expect_written('operator with all three edit grants corrects number, line and size together',
    pg_temp.rename(_v6, jsonb_build_object('container_number', _n6y, 'shipping_line', 'SFT', 'container_type', '40HC')), 1);
  PERFORM pg_temp.expect_refused('operator with all three edit grants corrects the driver',
    pg_temp.rename(_v6, '{"driver_name": "SOMEONE"}'::jsonb));
  PERFORM pg_temp.expect_refused('operator with all three edit grants corrects the gate-in time',
    pg_temp.rename(_v6, jsonb_build_object('gate_in_time', now() - interval '4 days')));

  -- Unchanged for admins.
  PERFORM pg_temp.act_as(_admin_a);
  PERFORM pg_temp.expect_written('yard admin corrects the number and line together',
    pg_temp.rename(_v5, jsonb_build_object('container_number', _n5x, 'shipping_line', 'SFT')), 1);
  PERFORM pg_temp.expect_written('yard admin corrects a gated-out container',
    pg_temp.rename(_v2, '{"driver_name": "FIXED DRIVER"}'::jsonb), 1);

  -- ── 3. cancel_inspection ─────────────────────────────────────────────────
  PERFORM pg_temp.act_as(_granted);
  PERFORM pg_temp.expect_written('granted operator cancels an approved inspection in their yard',
    pg_temp.cancel(_i2), 1);

  PERFORM pg_temp.act_as_postgres();
  SELECT * INTO _row FROM public.inspector_checks WHERE id = _i2;
  IF _row.status <> 'cancelled' OR _row.cancelled_by IS DISTINCT FROM _granted
     OR _row.cancelled_at IS NULL OR _row.cancel_reason <> 'wrong container number' THEN
    RAISE EXCEPTION 'FAIL the cancel did not land as expected: % % %', _row.status, _row.cancelled_by, _row.cancel_reason;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.activity_log
                  WHERE action = 'inspection_cancelled' AND user_id = _granted
                    AND yard_id = _yard_a AND metadata ->> 'check_id' = _i2::text) THEN
    RAISE EXCEPTION 'FAIL no activity log row for the cancel';
  END IF;
  RAISE NOTICE 'ok: the cancel is stamped and logged';

  PERFORM pg_temp.act_as(_granted);
  PERFORM pg_temp.expect_error('granted operator cancels the same inspection again',
    pg_temp.cancel(_i2), '23514');
  PERFORM pg_temp.expect_error('granted operator cancels a pending inspection',
    pg_temp.cancel(_i5), '23514');
  PERFORM pg_temp.expect_error('granted operator cancels without a reason',
    pg_temp.cancel(_i4, ' '), '23514');
  PERFORM pg_temp.expect_refused('granted operator cancels an inspection in another yard',
    pg_temp.cancel(_i3));
  PERFORM pg_temp.expect_refused('granted operator cancels straight through the table',
    format('UPDATE public.inspector_checks SET status = %L WHERE id = %L', 'cancelled', _i4));

  PERFORM pg_temp.act_as(_op_a);
  PERFORM pg_temp.expect_refused('plain operator cancels an inspection', pg_temp.cancel(_i4));

  PERFORM pg_temp.act_as(_insp_a);
  PERFORM pg_temp.expect_refused('inspector cancels an inspection', pg_temp.cancel(_i4));
  PERFORM pg_temp.expect_refused('inspector cancels straight through the table',
    format('UPDATE public.inspector_checks SET status = %L WHERE id = %L', 'cancelled', _i4));

  -- Admins, now through the same function.
  PERFORM pg_temp.act_as(_admin_a);
  PERFORM pg_temp.expect_refused('yard admin cancels an inspection in another yard', pg_temp.cancel(_i3));
  PERFORM pg_temp.expect_written('yard admin cancels an approved inspection in their yard', pg_temp.cancel(_i4), 1);

  PERFORM pg_temp.act_as(_super);
  PERFORM pg_temp.expect_written('super admin cancels an inspection in any yard', pg_temp.cancel(_i3), 1);

  PERFORM pg_temp.act_as_postgres();
  IF (SELECT cancelled_by FROM public.inspector_checks WHERE id = _i4) IS DISTINCT FROM _admin_a THEN
    RAISE EXCEPTION 'FAIL the admin''s cancel was not stamped with the admin';
  END IF;
  RAISE NOTICE 'user permissions: all checks passed';
END
$check$;

ROLLBACK;
