-- 0005_dashboard_snapshots.sql: 點名小幫手 v0.9.0
-- 上傳檔案轉儀表板：「儲存本週報表」的快照。只存各單位的統計數字與單位名稱，不存個人姓名、原始檔或影像。
-- 後端第一次呼叫時也會冪等建立（CREATE TABLE IF NOT EXISTS），這份檔案供 wrangler d1 migrations 使用。

CREATE TABLE IF NOT EXISTS dashboard_snapshots (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  scope_label TEXT NOT NULL,
  week_key TEXT NOT NULL,
  week_start TEXT NOT NULL,
  week_end TEXT NOT NULL,
  title TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  metrics_json TEXT NOT NULL,
  rows_json TEXT NOT NULL,
  values_json TEXT NOT NULL,
  hierarchy_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dashboard_snapshots_scope
  ON dashboard_snapshots (scope_key, week_start DESC);

CREATE INDEX IF NOT EXISTS idx_dashboard_snapshots_user
  ON dashboard_snapshots (created_by, created_at DESC);
