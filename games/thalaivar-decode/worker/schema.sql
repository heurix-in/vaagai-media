-- D1 schema for the THALAIVAR DECODE leaderboard.
CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,                 -- YYYY-MM-DD, India time
  device_hash TEXT NOT NULL,         -- salted hash of the browser's random id; no personal data
  name TEXT NOT NULL,
  district TEXT,
  score INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  accuracy INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (day, device_hash)          -- one daily entry per device
);
CREATE INDEX IF NOT EXISTS scores_day_score ON scores (day, score DESC);
CREATE INDEX IF NOT EXISTS scores_device ON scores (device_hash, score DESC);
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS submissions_ip ON submissions (ip_hash, created_at);
