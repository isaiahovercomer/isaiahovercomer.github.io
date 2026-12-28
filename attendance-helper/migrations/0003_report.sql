-- 0003_report.sql: 週報表（/report）用的資料表
-- 備註：/api/report/* 第一次被呼叫時會自動執行同一份 CREATE TABLE IF NOT EXISTS（見 functions/api/_lib/report-db.js），
--       所以這個檔案只是留存紀錄，不必手動套用。

CREATE TABLE IF NOT EXISTS report_units (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  owner_id TEXT,
  is_public INTEGER NOT NULL DEFAULT 1,
  schema_json TEXT NOT NULL DEFAULT '{}',
  source_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_report_units_owner ON report_units (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS report_weeks (
  unit_id TEXT NOT NULL,
  week_start TEXT NOT NULL,
  week_end TEXT NOT NULL,
  as_of TEXT,
  derived INTEGER NOT NULL DEFAULT 0,
  values_json TEXT NOT NULL,
  source TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (unit_id, week_start)
);

CREATE TABLE IF NOT EXISTS report_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS report_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  unit_slug TEXT,
  event_type TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_report_events_created ON report_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_report_events_user ON report_events (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS report_imports (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  unit_slug TEXT,
  kind TEXT NOT NULL,
  file_name TEXT,
  provider TEXT,
  model TEXT,
  status TEXT NOT NULL,
  message TEXT,
  result_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_report_imports_created ON report_imports (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_report_imports_user ON report_imports (user_id, created_at DESC);
