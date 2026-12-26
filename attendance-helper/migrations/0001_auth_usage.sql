-- 0001_auth_usage.sql: Users, multi-provider identities (Google <-> LINE) and usage events for 點名小幫手

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'line')),
  provider_sub TEXT NOT NULL,
  email TEXT,
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  revoked_at TEXT,
  revoked_reason TEXT,
  merged_into TEXT DEFAULT NULL,
  session_version INTEGER NOT NULL DEFAULT 1,
  login_count INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL,
  last_active_at TEXT NOT NULL
);

-- Not UNIQUE on purpose: a merged secondary row stays as an audit row (merged_into = primary id).
-- Uniqueness of (provider, provider_sub) is enforced by user_identities.
CREATE INDEX IF NOT EXISTS idx_users_provider_sub
  ON users (provider, provider_sub);

CREATE INDEX IF NOT EXISTS idx_users_status_active
  ON users (status, last_active_at DESC);

CREATE INDEX IF NOT EXISTS idx_users_email
  ON users (email);

CREATE INDEX IF NOT EXISTS idx_users_merged_into
  ON users (merged_into, last_active_at DESC);

CREATE TABLE IF NOT EXISTS user_identities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'line')),
  provider_sub TEXT NOT NULL,
  email TEXT,
  display_name TEXT,
  avatar_url TEXT,
  linked_at TEXT NOT NULL,
  last_login_at TEXT,
  UNIQUE (provider, provider_sub),
  UNIQUE (user_id, provider),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_identities_user_id
  ON user_identities (user_id);

CREATE INDEX IF NOT EXISTS idx_user_identities_email
  ON user_identities (email);

CREATE TABLE IF NOT EXISTS usage_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  route TEXT,
  target TEXT,
  lang TEXT,
  meta_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_usage_events_user_created
  ON usage_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_events_created
  ON usage_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_events_type_created
  ON usage_events (event_type, created_at DESC);
