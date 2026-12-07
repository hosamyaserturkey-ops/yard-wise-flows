-- Correct the gate-in date of 25 WEL containers to the day they came into the
-- yard (EVL), from the yard's own list.
--
-- They were entered in the app on 5 Dec 2026, after WEL was added to the
-- system on 4 Dec, so each was recorded as gated in on 5 Dec. They actually
-- came in on 2, 3 or 4 Dec. Only the date moves: each keeps the time of day it
-- was recorded at (Amman time), its ticket number, block, row, arrival date and
-- free days. The trip is anchored on WEL's port list arrival (21 or 26 Nov),
-- so every one stays in yard on its current trip, inside free time, with no
-- demurrage owed.
--
-- WEDU2687630 and BSIU8475571 are listed as 4 Dec too, but stay at 6 Dec:
-- that is when they were gated in with one day of demurrage collected (QLICK),
-- and the yard chose to leave them as recorded.
--
-- Each change is logged in activity_log as a container_edited entry, the same
-- shape admin_edit_container writes, under the admin who asked for it. The
-- statement checks that exactly these 25 open visits, all recorded on 5 Dec,
-- change, or it changes nothing.

DO $$
DECLARE
  _admin  constant uuid := 'a2ee72bd-cbf7-4341-a1c3-fc01eb8acc31';
  _reason constant text := 'Gate-in date corrected to the day it came into the yard (yard list); entered in the app on 5 Dec after WEL was added.';
  _r      record;
  _new    timestamptz;
  _n      int := 0;
BEGIN
  FOR _r IN
    SELECT v.id AS visit_id, v.yard_id, v.gate_in_time, c.container_number, s.d
      FROM (VALUES
        ('BSIU8484608', DATE '2026-12-02'), ('BSIU8348237', DATE '2026-12-02'),
        ('BSIU3417823', DATE '2026-12-02'), ('TEMU4404644', DATE '2026-12-02'),
        ('BSIU9899785', DATE '2026-12-02'), ('WHLU5663619', DATE '2026-12-02'),
        ('BMOU2561928', DATE '2026-12-02'),
        ('BSIU8344859', DATE '2026-12-03'), ('BSIU8237151', DATE '2026-12-03'),
        ('BSIU8047681', DATE '2026-12-03'), ('BSIU3440850', DATE '2026-12-03'),
        ('BSIU8340350', DATE '2026-12-03'), ('BSIU3324654', DATE '2026-12-03'),
        ('BSIU9833371', DATE '2026-12-03'), ('EITU0325226', DATE '2026-12-03'),
        ('BSIU3432767', DATE '2026-12-03'), ('BSIU8485158', DATE '2026-12-03'),
        ('EITU1174417', DATE '2026-12-03'), ('TEMU4590894', DATE '2026-12-03'),
        ('EITU0257760', DATE '2026-12-03'),
        ('TEMU3852304', DATE '2026-12-04'), ('XHCU2822898', DATE '2026-12-04'),
        ('BSIU3438087', DATE '2026-12-04'), ('OCGU2022551', DATE '2026-12-04'),
        ('INBU3838824', DATE '2026-12-04')
      ) AS s(n, d)
      JOIN public.containers c ON c.container_number = s.n AND c.shipping_line = 'WEL'
      JOIN public.container_visits v ON v.container_id = c.id
     WHERE v.gate_out_time IS NULL
       AND (v.gate_in_time AT TIME ZONE 'Asia/Amman')::date = DATE '2026-12-05'
     FOR UPDATE OF v
  LOOP
    _new := (_r.d + (_r.gate_in_time AT TIME ZONE 'Asia/Amman')::time) AT TIME ZONE 'Asia/Amman';
    UPDATE public.container_visits SET gate_in_time = _new, updated_at = now() WHERE id = _r.visit_id;
    INSERT INTO public.activity_log (user_id, yard_id, action, container_id, container_number, shift, occurred_at, metadata)
    VALUES (_admin, _r.yard_id, 'container_edited', _r.visit_id, _r.container_number,
            public.current_work_shift(), now(),
            jsonb_build_object(
              'changes', jsonb_build_array(jsonb_build_object('field', 'gate_in_time', 'from', _r.gate_in_time, 'to', _new)),
              'reason', _reason,
              'visit_id', _r.visit_id));
    _n := _n + 1;
  END LOOP;
  IF _n <> 25 THEN
    RAISE EXCEPTION 'Expected to correct 25 WEL gate-ins, matched %. Nothing was changed.', _n;
  END IF;
END
$$;
