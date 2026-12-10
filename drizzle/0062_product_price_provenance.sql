-- Apply: node scripts/db-migrate.mjs --dir drizzle
-- Rollback: drizzle/0062_product_price_provenance_down.sql; deploy code that does not use these fields first.
ALTER TABLE supplier_products
  ADD COLUMN price_source text,
  ADD COLUMN price_verified_at timestamptz;

ALTER TABLE products
  ADD COLUMN price_source text,
  ADD COLUMN price_verified_at timestamptz;
