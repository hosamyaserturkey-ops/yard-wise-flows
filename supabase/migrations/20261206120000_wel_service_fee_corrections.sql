-- Correct two WEL payments to the 5 JOD service fee that was actually taken.
--
-- WEL's service fee is 5 JOD (see src/components/DemurrageCollectionDialog.tsx),
-- but until that shipped the app charged WEL the 7 JOD default. Four WEL
-- payments were recorded at 7 between 5 and 6 Dec 2026. Per the yard, two of
-- them were collected at 5 JOD and are corrected here to match the money:
--
--   WEDU2687630  QLICK  demurrage 42.72  total 49.72 -> 47.72
--   BSIU8475571  QLICK  demurrage 85.44  total 92.44 -> 90.44
--
-- The other two, BSIU3436150 and BSIU3434163, really were collected at 7 JOD
-- and are left as they are.
--
-- Only the yard's side moves: service_fee, yard_share (equal to the service
-- fee) and the legacy handling_fee mirror go to 5, and total_collected to
-- demurrage + 5, as on every other 5 JOD payment. demurrage_amount and
-- shipping_line_share, what WEL is owed, are unchanged. Neither payment is
-- voided, transferred to the line, or in a closed month. The statement checks
-- that exactly these two rows change, or it changes nothing.

DO $$
DECLARE
  _n int;
BEGIN
  UPDATE public.demurrage_payments
     SET service_fee     = 5,
         handling_fee    = 5,
         yard_share      = 5,
         total_collected = demurrage_amount + 5
   WHERE shipping_line = 'WEL'
     AND container_number IN ('WEDU2687630', 'BSIU8475571')
     AND service_fee = 7
     AND voided_at IS NULL
     AND transferred = false;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 2 THEN
    RAISE EXCEPTION 'Expected to correct 2 WEL payments, matched %. Nothing was changed.', _n;
  END IF;
END
$$;
