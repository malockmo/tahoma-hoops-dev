-- STAGE ONLY. Do not execute on production until independently approved and reviewed.
-- Additive schema: deliberately leaves app_environment schema_version=1 so the
-- existing identity-only Worker remains compatible. No existing rows are updated.
CREATE TABLE IF NOT EXISTS prod_private_pilot (
  owner_uid TEXT PRIMARY KEY NOT NULL REFERENCES accounts(uid),
  active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)),
  scope_version TEXT NOT NULL CHECK(scope_version='private-season-v1'),
  approved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Only one enrolled adult may be active in the initial pilot.
CREATE UNIQUE INDEX IF NOT EXISTS prod_private_pilot_one_active
  ON prod_private_pilot(active) WHERE active=1;
-- No enrollment, account creation, real records, or automatic deletion here.
