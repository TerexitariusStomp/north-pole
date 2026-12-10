-- Apply: node scripts/db-migrate.mjs --dir drizzle
-- Rollback: drizzle/0060_camp_participation_down.sql; deploy code that does not use this table first.
CREATE TABLE cycle_camp_participation (
  cycle_id text NOT NULL REFERENCES order_cycles(cycle_id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
  opted_in boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cycle_camp_participation_pkey PRIMARY KEY (cycle_id, member_id)
);

CREATE INDEX cycle_camp_participation_member_idx
  ON cycle_camp_participation(member_id, opted_in);
