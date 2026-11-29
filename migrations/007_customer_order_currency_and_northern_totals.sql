ALTER TABLE tolip_orders
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'yer_north',
  ADD COLUMN IF NOT EXISTS items_total_north numeric(12,2),
  ADD COLUMN IF NOT EXISTS conversion_rate_to_north numeric(14,8) NOT NULL DEFAULT 1;

-- Historical orders were recorded using the store's old default northern price.
UPDATE tolip_orders
SET items_total_north = items_total
WHERE items_total_north IS NULL
  AND items_total IS NOT NULL;

INSERT INTO tolip_schema_migrations (version, name)
VALUES (7, 'customer-order-currency-and-northern-totals')
ON CONFLICT (version) DO NOTHING;
