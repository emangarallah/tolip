-- Regional before-discount prices for each product size/type.
ALTER TABLE tolip_product_variants
  ADD COLUMN IF NOT EXISTS original_price_sar numeric(12,2),
  ADD COLUMN IF NOT EXISTS original_price_yer_south numeric(12,2),
  ADD COLUMN IF NOT EXISTS original_price_yer_north numeric(12,2);

INSERT INTO tolip_schema_migrations (version, name)
VALUES (4, 'product-variant-regional-discount-prices')
ON CONFLICT (version) DO NOTHING;
