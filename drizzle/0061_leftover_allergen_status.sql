-- Apply: node scripts/db-migrate.mjs --dir drizzle
-- Rollback: drizzle/0061_leftover_allergen_status_down.sql; deploy code that does not use this column first.
ALTER TABLE leftover_posts
  ADD COLUMN allergen_info_status text NOT NULL DEFAULT 'unknown';

ALTER TABLE leftover_posts
  ADD CONSTRAINT leftover_posts_allergen_info_status_check
  CHECK (allergen_info_status IN ('known', 'unknown'));
