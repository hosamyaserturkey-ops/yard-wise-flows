-- Record 13 containers as in the yard (EVL) since 24 Nov 2026, from the
-- yard's HKY, OSC and MHL sheets.
--
-- All 13 came into the yard on 24 Nov 2026 but were never gated in in the
-- app: none has a container record, a visit, an inspection or an activity
-- entry. Each is added the way the MHL backfill of 27 Nov was: gated in at
-- noon Amman time on 24 Nov (the sheets give the date only), with no block,
-- row, driver or truck, the sheet's port arrival date and 21 free days,
-- recorded under the yard admin, and logged in activity_log as a gate_in
-- marked backfilled. Each gets its ticket number from the usual sequence.
--
--   HKY  10 x 40HC  port arrival 21 Nov 2026
--   OSC   1 x 40HC  port arrival  8 Nov 2026
--   MHL   2 x 40HC  port arrival 20 Nov 2026
--
-- Arrival date, free days and size match the port list for all 13. The port
-- list has CICU6784884 under WOM; the yard's sheet lists it as OSC, and it is
-- recorded as OSC. Both lines bill on the same tariff.
--
-- Nothing was owed at gate-in: on 24 Nov each was well inside its 21 free
-- days from port arrival. Days in the yard since then are charged at gate-out
-- as usual.
--
-- The statement refuses to run if any of the 13 is already on file, and
-- checks that exactly 13 visits are created, or it changes nothing.

DO $$
DECLARE
  _admin constant uuid := 'a2ee72bd-cbf7-4341-a1c3-fc01eb8acc31';
  _yard  constant uuid := '74620431-0a8b-4437-bd95-43ab21327740';  -- EVL
  _at    constant timestamptz := TIMESTAMP '2026-11-24 12:00' AT TIME ZONE 'Asia/Amman';
  _note  constant text := 'Came into the yard on 24 Nov 2026 but was never gated in in the app; gate-in time is noon on that date.';
  _r     record;
  _cid   uuid;
  _vid   uuid;
  _n     int := 0;
BEGIN
  CREATE TEMP TABLE _sheet (n text, line text, arrival date, sheet_row int) ON COMMIT DROP;
  INSERT INTO _sheet VALUES
    ('TCNU9744800', 'HKY', DATE '2026-11-21',  2), ('TGHU6437736', 'HKY', DATE '2026-11-21',  3),
    ('FWRU0440963', 'HKY', DATE '2026-11-21',  4), ('FWRU0442009', 'HKY', DATE '2026-11-21',  5),
    ('CMAU5878014', 'HKY', DATE '2026-11-21',  6), ('CBHU9048049', 'HKY', DATE '2026-11-21',  7),
    ('DRYU9443403', 'HKY', DATE '2026-11-21',  8), ('FCIU9628169', 'HKY', DATE '2026-11-21',  9),
    ('FCIU9649388', 'HKY', DATE '2026-11-21', 10), ('FCIU9469030', 'HKY', DATE '2026-11-21', 11),
    ('CICU6784884', 'OSC', DATE '2026-11-08',  2),
    ('ESHU7279906', 'MHL', DATE '2026-11-20',  2), ('CIMU3895950', 'MHL', DATE '2026-11-20',  3);

  IF EXISTS (SELECT 1 FROM public.containers c JOIN _sheet s ON s.n = c.container_number) THEN
    RAISE EXCEPTION 'One or more of the 13 containers is already on file. Nothing was changed.';
  END IF;

  FOR _r IN SELECT * FROM _sheet ORDER BY line, sheet_row LOOP
    INSERT INTO public.containers (container_number, container_type, shipping_line)
    VALUES (_r.n, '40HC', _r.line)
    RETURNING id INTO _cid;

    INSERT INTO public.container_visits
      (container_id, yard_id, gate_in_time, status, port_arrival_date, free_days, created_by)
    VALUES (_cid, _yard, _at, 'in-yard', _r.arrival, 21, _admin)
    RETURNING id INTO _vid;

    INSERT INTO public.activity_log (user_id, yard_id, action, container_id, container_number, shift, occurred_at, metadata)
    VALUES (_admin, _yard, 'gate_in', _vid, _r.n, 'day', _at,
            jsonb_build_object(
              'block', NULL,
              'row', NULL,
              'note', _note,
              'source', _r.line || ' spreadsheet import',
              'sheet_row', _r.sheet_row,
              'backfilled', true,
              'on_port_list', true,
              'demurrage_collected_jod', 0)
            || CASE WHEN _r.n = 'CICU6784884' THEN jsonb_build_object('port_list_line', 'WOM') ELSE '{}'::jsonb END);
    _n := _n + 1;
  END LOOP;

  IF _n <> 13 THEN
    RAISE EXCEPTION 'Expected to gate in 13 containers, created %. Nothing was changed.', _n;
  END IF;
END
$$;
