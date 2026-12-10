-- Apply: node scripts/db-migrate.mjs --dir drizzle
-- Rollback: drizzle/0063_camp_meal_plans_down.sql; deploy code that does not use this table first.
CREATE TABLE camp_meal_plans (
  meal_plan_id text PRIMARY KEY,
  cycle_id text NOT NULL REFERENCES order_cycles(cycle_id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
  meal_date date NOT NULL,
  meal_slot text NOT NULL,
  menu_text text NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT camp_meal_plans_slot_check CHECK (meal_slot IN ('breakfast','lunch','dinner','other')),
  CONSTRAINT camp_meal_plans_camp_date_slot_uniq UNIQUE (cycle_id, member_id, meal_date, meal_slot)
);
CREATE INDEX camp_meal_plans_cycle_date_idx ON camp_meal_plans(cycle_id, meal_date);
