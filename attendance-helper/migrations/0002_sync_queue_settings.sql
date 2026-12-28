-- 0002_sync_queue_settings.sql: 點名小幫手 v0.7.0
-- 1) sync_queue：「一鍵同步全區資料到點名系統」的標準化匯入封包（後端驗證、去重後才寫入）
-- 2) user_settings：每個帳號自己的「我的召會單位」（召會／會所／小區／小排）

CREATE TABLE IF NOT EXISTS sync_queue (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  year INTEGER NOT NULL,
  week INTEGER NOT NULL,
  payload_hash TEXT NOT NULL,
  record_count INTEGER NOT NULL,
  people_count INTEGER NOT NULL,
  xiao_count INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
  official_status INTEGER,
  official_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_queue_hash
  ON sync_queue (payload_hash);

CREATE INDEX IF NOT EXISTS idx_sync_queue_week
  ON sync_queue (year, week, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sync_queue_user_created
  ON sync_queue (created_by, created_at DESC);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY,
  unit_json TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
