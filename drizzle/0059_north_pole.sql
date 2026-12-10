-- Apply: node scripts/db-migrate.mjs --dir drizzle (before deploying).
-- Rollback: drizzle/0059_north_pole_down.sql; deploy code that does not use these objects first.
ALTER TABLE members
  ADD COLUMN discord_user_id text,
  ADD COLUMN camp_headcount integer NOT NULL DEFAULT 1,
  ADD COLUMN costco_membership boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX members_discord_user_id_uniq ON members (discord_user_id) WHERE discord_user_id IS NOT NULL;
ALTER TABLE members ADD CONSTRAINT members_camp_headcount_check CHECK (camp_headcount BETWEEN 1 AND 500);

ALTER TABLE supplier_products
  ADD COLUMN actual_store text,
  ADD COLUMN storage_class text,
  ADD COLUMN nutrition_category text,
  ADD COLUMN allergen_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN dietary_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN package_quantity numeric(10,3),
  ADD COLUMN package_unit text,
  ADD COLUMN purchase_unit text;

ALTER TABLE products
  ADD COLUMN actual_store text,
  ADD COLUMN storage_class text,
  ADD COLUMN nutrition_category text,
  ADD COLUMN allergen_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN dietary_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN package_quantity numeric(10,3),
  ADD COLUMN package_unit text,
  ADD COLUMN purchase_unit text;

ALTER TABLE supplier_products ADD CONSTRAINT supplier_products_actual_store_check CHECK (actual_store IN ('costco','winco','tempakh','other'));
ALTER TABLE products ADD CONSTRAINT products_actual_store_check CHECK (actual_store IN ('costco','winco','tempakh','other'));
ALTER TABLE supplier_products ADD CONSTRAINT supplier_products_storage_class_check CHECK (storage_class IN ('shelf_stable','refrigerated','frozen','produce','hot'));
ALTER TABLE products ADD CONSTRAINT products_storage_class_check CHECK (storage_class IN ('shelf_stable','refrigerated','frozen','produce','hot'));
ALTER TABLE supplier_products ADD CONSTRAINT supplier_products_tags_arrays CHECK (jsonb_typeof(allergen_tags)='array' AND jsonb_typeof(dietary_tags)='array');
ALTER TABLE products ADD CONSTRAINT products_tags_arrays CHECK (jsonb_typeof(allergen_tags)='array' AND jsonb_typeof(dietary_tags)='array');

CREATE TABLE custom_order_items (
  custom_item_id text PRIMARY KEY,
  cycle_id text NOT NULL REFERENCES order_cycles(cycle_id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
  item_name text NOT NULL,
  quantity numeric(10,3) NOT NULL,
  unit text NOT NULL,
  notes text,
  max_price numeric(10,2),
  substitutions_allowed boolean NOT NULL DEFAULT true,
  required boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'submitted',
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT custom_order_items_status_check CHECK (status IN ('submitted','approved','rejected','purchased','substituted','unavailable')),
  CONSTRAINT custom_order_items_quantity_check CHECK (quantity > 0 AND quantity <= 99999),
  CONSTRAINT custom_order_items_max_price_check CHECK (max_price IS NULL OR max_price >= 0)
);
CREATE INDEX custom_order_items_cycle_idx ON custom_order_items(cycle_id);
CREATE INDEX custom_order_items_member_cycle_idx ON custom_order_items(member_id, cycle_id);

CREATE TABLE shopping_item_states (
  shopping_state_id text PRIMARY KEY,
  cycle_id text NOT NULL REFERENCES order_cycles(cycle_id) ON DELETE CASCADE,
  store text NOT NULL,
  item_key text NOT NULL,
  item_name text NOT NULL,
  needed_quantity numeric(10,3) NOT NULL,
  unit text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  purchased_quantity numeric(10,3),
  actual_price numeric(10,2),
  substitution_note text,
  shopper_member_id text REFERENCES members(member_id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, store, item_key),
  CONSTRAINT shopping_item_states_store_check CHECK (store IN ('costco','winco','tempakh','other')),
  CONSTRAINT shopping_item_states_status_check CHECK (status IN ('pending','purchased','substituted','unavailable')),
  CONSTRAINT shopping_item_states_quantities_check CHECK (needed_quantity >= 0 AND (purchased_quantity IS NULL OR purchased_quantity >= 0))
);
CREATE INDEX shopping_item_states_cycle_store_idx ON shopping_item_states(cycle_id, store);

CREATE TABLE receipt_files (
  receipt_id text PRIMARY KEY,
  cycle_id text NOT NULL REFERENCES order_cycles(cycle_id) ON DELETE CASCADE,
  store text NOT NULL,
  object_key text NOT NULL UNIQUE,
  content_type text NOT NULL,
  byte_size integer NOT NULL,
  sha256 text NOT NULL,
  uploaded_by text NOT NULL REFERENCES members(member_id) ON DELETE RESTRICT,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  total_cents integer,
  CONSTRAINT receipt_files_store_check CHECK (store IN ('costco','winco','tempakh','other')),
  CONSTRAINT receipt_files_size_check CHECK (byte_size > 0 AND byte_size <= 10485760),
  CONSTRAINT receipt_files_sha256_check CHECK (sha256 ~ '^[a-f0-9]{64}$')
);
CREATE INDEX receipt_files_cycle_idx ON receipt_files(cycle_id);

CREATE TABLE week_assignments (
  assignment_id text PRIMARY KEY,
  cycle_id text NOT NULL REFERENCES order_cycles(cycle_id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
  role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, role, member_id),
  CONSTRAINT week_assignments_role_check CHECK (role IN ('shopper','distributor','coordinator'))
);
CREATE INDEX week_assignments_cycle_role_idx ON week_assignments(cycle_id, role);

CREATE TABLE leftover_posts (
  leftover_id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
  cycle_id text REFERENCES order_cycles(cycle_id) ON DELETE SET NULL,
  description text NOT NULL,
  quantity numeric(10,3),
  unit text,
  kind text NOT NULL,
  storage_class text,
  ingredients text,
  allergen_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  available_until timestamptz,
  status text NOT NULL DEFAULT 'open',
  claimed_by text REFERENCES members(member_id) ON DELETE SET NULL,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leftover_posts_kind_check CHECK (kind IN ('cooked','raw','packaged')),
  CONSTRAINT leftover_posts_status_check CHECK (status IN ('open','claimed','closed','expired')),
  CONSTRAINT leftover_posts_tags_array CHECK (jsonb_typeof(allergen_tags)='array')
);
CREATE INDEX leftover_posts_status_until_idx ON leftover_posts(status, available_until);

CREATE TABLE waste_events (
  waste_event_id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
  cycle_id text REFERENCES order_cycles(cycle_id) ON DELETE SET NULL,
  item_name text NOT NULL,
  quantity numeric(10,3),
  unit text,
  reason text NOT NULL,
  avoidable boolean NOT NULL DEFAULT true,
  estimated_cost_cents integer,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT waste_events_reason_check CHECK (reason IN ('spoiled','overcooked','overordered','damaged','expired','other')),
  CONSTRAINT waste_events_quantity_check CHECK (quantity IS NULL OR quantity > 0)
);
CREATE INDEX waste_events_member_occurred_idx ON waste_events(member_id, occurred_at);
