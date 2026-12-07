-- Add the BML shipping line.
--
-- Same pattern as 20261204120000_add_wel_shipping_line.sql: the booking form
-- and the edit dialogs (container, booking) build their line dropdowns from
-- this table, and the admin edit functions reject any line code not listed
-- here. Gate In, Reports, Port Data and User Management read the static
-- SHIPPING_LINES list in src/lib/shippingLines.ts, which gets the same code in
-- the same change.
--
-- name is set to the code, as for the other lines: no separate display name is
-- on file. BML's demurrage rules live in src/lib/demurrage.ts: 14 free days,
-- then per day $125/$200 (days 15-17), $180/$280 (18-21), $225/$350 (22-27)
-- and $350/$450 (day 28 on), 20ft/40ft. Its service fee is 5 JOD.

INSERT INTO public.shipping_lines (code, name) VALUES
  ('BML', 'BML')
ON CONFLICT (code) DO NOTHING;
