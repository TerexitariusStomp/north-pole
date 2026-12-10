ALTER TABLE products
  DROP COLUMN IF EXISTS price_verified_at,
  DROP COLUMN IF EXISTS price_source;

ALTER TABLE supplier_products
  DROP COLUMN IF EXISTS price_verified_at,
  DROP COLUMN IF EXISTS price_source;
