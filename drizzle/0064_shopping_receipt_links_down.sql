DROP INDEX IF EXISTS shopping_item_states_receipt_idx;
ALTER TABLE shopping_item_states DROP COLUMN IF EXISTS receipt_id;
