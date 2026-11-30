ALTER TABLE tolip_orders
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

-- Historical orders had no confirmation timestamp. Keep them in reports by
-- using their original creation date as the available historical reference.
UPDATE tolip_orders
SET confirmed_at = created_at
WHERE confirmed_at IS NULL
  AND status IN ('confirmed', 'processing', 'out_for_delivery', 'delivered');

INSERT INTO tolip_schema_migrations (version, name)
VALUES (8, 'order-confirmation-timestamp')
ON CONFLICT (version) DO NOTHING;
