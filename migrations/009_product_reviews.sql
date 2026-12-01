-- Product reviews with moderated guest submissions and admin-imported image galleries.
CREATE TABLE IF NOT EXISTS tolip_product_reviews (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES tolip_products(id) ON DELETE CASCADE,
  customer_name text NOT NULL CHECK (char_length(customer_name) BETWEEN 1 AND 60),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  images jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(images) = 'array' AND jsonb_array_length(images) <= 6),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  source text NOT NULL CHECK (source IN ('customer', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tolip_product_reviews_product_status_created_idx
  ON tolip_product_reviews (product_id, status, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON tolip_product_reviews TO tolip_runtime;
ALTER TABLE tolip_product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE tolip_product_reviews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tolip_product_reviews_read ON tolip_product_reviews;
CREATE POLICY tolip_product_reviews_read ON tolip_product_reviews
  FOR SELECT USING (
    current_setting('app.actor_role', true) IN ('admin', 'bootstrap')
    OR (
      status = 'approved'
      AND EXISTS (
        SELECT 1 FROM tolip_products p
        WHERE p.id = tolip_product_reviews.product_id AND p.is_active = true
      )
    )
  );

DROP POLICY IF EXISTS tolip_product_reviews_public_insert ON tolip_product_reviews;
CREATE POLICY tolip_product_reviews_public_insert ON tolip_product_reviews
  FOR INSERT WITH CHECK (
    current_setting('app.actor_role', true) = 'public'
    AND status = 'pending'
    AND source = 'customer'
    AND images = '[]'::jsonb
    AND EXISTS (
      SELECT 1 FROM tolip_products p
      WHERE p.id = tolip_product_reviews.product_id AND p.is_active = true
    )
  );

DROP POLICY IF EXISTS tolip_product_reviews_admin_write ON tolip_product_reviews;
CREATE POLICY tolip_product_reviews_admin_write ON tolip_product_reviews
  FOR ALL USING (current_setting('app.actor_role', true) IN ('admin', 'bootstrap'))
  WITH CHECK (current_setting('app.actor_role', true) IN ('admin', 'bootstrap'));

INSERT INTO tolip_schema_migrations (version, name)
VALUES (9, 'product-reviews-with-multiple-images')
ON CONFLICT (version) DO NOTHING;
