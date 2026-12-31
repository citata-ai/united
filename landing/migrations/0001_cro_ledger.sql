-- First-party CRO Layer 1 ledger (citata_cro_ledger).
-- Unsampled exposures and conversions ready for Tier 1/2 Bayesian A/B testing,
-- plus shared atomic rate-limit counters for POST /_r replay uploads.
-- Tier 0 (active for the first 60 days while <400 visits/mo) records only
-- exp_id = 'tier0' and variant = 'control' with zero traffic splitting.

CREATE TABLE IF NOT EXISTS exposures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exp_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  path TEXT NOT NULL,
  device_class TEXT NOT NULL,
  ai_source TEXT NOT NULL DEFAULT '',
  ai_via TEXT NOT NULL DEFAULT '',
  first_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(exp_id, variant, visitor_hash)
);

CREATE INDEX IF NOT EXISTS idx_exposures_exp_variant
  ON exposures (exp_id, variant, first_seen_at);

CREATE TABLE IF NOT EXISTS conversions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exp_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  goal TEXT NOT NULL,
  path TEXT NOT NULL,
  selector TEXT NOT NULL DEFAULT '',
  ai_source TEXT NOT NULL DEFAULT '',
  ai_via TEXT NOT NULL DEFAULT '',
  value_num REAL NOT NULL DEFAULT 1,
  converted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(exp_id, variant, visitor_hash, goal)
);

CREATE INDEX IF NOT EXISTS idx_conversions_exp_goal
  ON conversions (exp_id, variant, goal, converted_at);

CREATE TABLE IF NOT EXISTS cro_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cro_rate_limits_reset
  ON cro_rate_limits (reset_at);
