-- Cancel the gate-out of SNBU8145545 (OSC 40HC, ticket 1496): it was gated out
-- in the app by mistake and is still in the yard.
--
-- It was released at the gate on 19 Dec 2026 (16:29 UTC) against booking
-- .OSC.TO.ACT (WORLD OF MILES), seal 1, driver MOURTADA, truck 6070364, no
-- fees. This puts the visit back as it was before that: in yard at block OSC,
-- row 00 (where it was gated in on 13 Dec; it was never moved), with no
-- gate-out time, operator, fees, booking, seal or collecting driver and truck,
-- the same as every other OSC container in the yard. Its gate-in, ticket
-- number, port arrival date and free days are untouched.
--
-- The booking's gate-out count goes down by one, since the container did not
-- leave against it. No reservation, payment or EDI message was ever recorded
-- for this trip, so there is nothing else to undo. The printed gate-out ticket
-- is void.
--
-- The original gate_out entry stays in activity_log. Two entries record the
-- reversal: a container_edited entry with each field's before and after (the
-- shape admin_edit_container writes, plus the booking number so it shows in
-- the booking's history) and a booking_edited entry for the count (the shape
-- admin_edit_booking writes). The statement checks the visit is still the
-- mistaken gate-out, or it changes nothing.

DO $$
DECLARE
  _admin      constant uuid := 'a38962bb-6c7f-44f0-b3e5-b4696337ac28';
  _visit_id   constant uuid := 'fdf10134-fd3c-4d21-93de-9ac9178da387';
  _booking_id constant uuid := '74fcb77c-2012-4c4d-b6e6-13c86000f206';
  _reason     constant text := 'Gate-out cancelled: gated out by mistake on 19 Dec, the container is still in the yard. Restored to in yard at OSC / 00.';
  _v       public.container_visits%ROWTYPE;
  _b       public.bookings%ROWTYPE;
  _number  text;
BEGIN
  SELECT * INTO _v FROM public.container_visits WHERE id = _visit_id FOR UPDATE;
  SELECT container_number INTO _number FROM public.containers WHERE id = _v.container_id;
  IF _number IS DISTINCT FROM 'SNBU8145545'
     OR _v.status IS DISTINCT FROM 'out'
     OR _v.gate_out_time IS DISTINCT FROM '2026-12-19 16:29:32.64+00'::timestamptz
     OR _v.booking_id IS DISTINCT FROM _booking_id THEN
    RAISE EXCEPTION 'SNBU8145545 is not in the gated-out state this fix expects. Nothing was changed.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.container_visits
              WHERE container_id = _v.container_id AND gate_out_time IS NULL) THEN
    RAISE EXCEPTION 'SNBU8145545 already has an open visit. Nothing was changed.';
  END IF;

  SELECT * INTO _b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF NOT FOUND OR _b.gated_out_containers < 1 THEN
    RAISE EXCEPTION 'Booking .OSC.TO.ACT has no gate-out to take back. Nothing was changed.';
  END IF;

  UPDATE public.container_visits
     SET status                = 'in-yard',
         gate_out_time         = NULL,
         gated_out_by          = NULL,
         fees                  = NULL,
         gate_out_driver_name  = NULL,
         gate_out_truck_number = NULL,
         booking_id            = NULL,
         booking_number        = NULL,
         seal_number           = NULL,
         yard_block            = 'OSC',
         yard_row              = '00',
         updated_at            = now()
   WHERE id = _visit_id;

  UPDATE public.bookings
     SET gated_out_containers = gated_out_containers - 1,
         updated_at = now()
   WHERE id = _booking_id;

  INSERT INTO public.activity_log (user_id, yard_id, action, container_id, container_number, shift, occurred_at, metadata)
  VALUES (_admin, _v.yard_id, 'container_edited', _v.id, _number,
          public.current_work_shift(), now(),
          jsonb_build_object(
            'changes', jsonb_build_array(
              jsonb_build_object('field', 'status',                'from', _v.status,                'to', 'in-yard'),
              jsonb_build_object('field', 'gate_out_time',         'from', _v.gate_out_time,         'to', NULL),
              jsonb_build_object('field', 'gated_out_by',          'from', _v.gated_out_by,          'to', NULL),
              jsonb_build_object('field', 'fees',                  'from', _v.fees,                  'to', NULL),
              jsonb_build_object('field', 'gate_out_driver_name',  'from', _v.gate_out_driver_name,  'to', NULL),
              jsonb_build_object('field', 'gate_out_truck_number', 'from', _v.gate_out_truck_number, 'to', NULL),
              jsonb_build_object('field', 'booking_number',        'from', _v.booking_number,        'to', NULL),
              jsonb_build_object('field', 'seal_number',           'from', _v.seal_number,           'to', NULL),
              jsonb_build_object('field', 'yard_block',            'from', _v.yard_block,            'to', 'OSC'),
              jsonb_build_object('field', 'yard_row',              'from', _v.yard_row,              'to', '00')),
            'reason', _reason,
            'visit_id', _v.id,
            'booking_number', _v.booking_number));

  INSERT INTO public.activity_log (user_id, yard_id, action, container_id, container_number, shift, occurred_at, metadata)
  VALUES (_admin, _b.yard_id, 'booking_edited', NULL, NULL,
          public.current_work_shift(), now(),
          jsonb_build_object(
            'changes', jsonb_build_array(
              jsonb_build_object('field', 'gated_out_containers',
                                 'from', _b.gated_out_containers,
                                 'to', _b.gated_out_containers - 1)),
            'reason', 'SNBU8145545 gate-out cancelled (gated out by mistake, still in the yard).',
            'booking_id', _b.id,
            'booking_number', _b.booking_number));
END
$$;
