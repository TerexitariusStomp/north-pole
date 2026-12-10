-- Apply: node scripts/db-migrate.mjs --dir drizzle
-- Rollback: drizzle/0064_shopping_receipt_links_down.sql; deploy code that does not use this column first.
ALTER TABLE shopping_item_states
  ADD COLUMN receipt_id text REFERENCES receipt_files(receipt_id) ON DELETE SET NULL;

CREATE INDEX shopping_item_states_receipt_idx ON shopping_item_states(receipt_id);
