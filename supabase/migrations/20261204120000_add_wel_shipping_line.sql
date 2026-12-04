-- Add the WEL shipping line.
--
-- Same pattern as 20261126120000_add_mhl_shipping_line.sql: the booking form
-- and the edit dialogs (container, booking) build their line dropdowns from
-- this table, and the admin edit functions reject any line code not listed
-- here. Gate In, Reports, Port Data and User Management read the static
-- SHIPPING_LINES list in src/lib/shippingLines.ts, which gets the same code in
-- the same change.
--
-- name is set to the code, as for the other lines: no separate display name is
-- on file. WEL's demurrage rules live in src/lib/demurrage.ts: 14 or 21 free
-- days per container from its port list (14 when a container isn't listed),
-- then $60/day for 20ft and $120/day for 40ft.

INSERT INTO public.shipping_lines (code, name) VALUES
  ('WEL', 'WEL')
ON CONFLICT (code) DO NOTHING;
