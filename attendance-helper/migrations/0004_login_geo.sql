-- 登入國家記錄表：只記錄國家代碼，不存 IP、使用者 ID 或 email
CREATE TABLE IF NOT EXISTS login_geo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site TEXT NOT NULL,
  provider TEXT NOT NULL,
  country TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_geo_at ON login_geo (at);
