-- Choose which regional currency a fixed-amount promotion applies to.
ALTER TABLE tolip_offers
  ADD COLUMN IF NOT EXISTS fixed_currency text NOT NULL DEFAULT 'yer_north';

INSERT INTO tolip_schema_migrations (version, name)
VALUES (5, 'fixed-currency-for-offers')
ON CONFLICT (version) DO NOTHING;
