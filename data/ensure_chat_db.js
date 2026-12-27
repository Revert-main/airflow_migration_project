const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('C:\\Users\\User\\airflow_migration_project\\infinity_memory\\sara_sql.db');
db.exec(`CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL DEFAULT 'dark',
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  source TEXT DEFAULT '',
  meta TEXT DEFAULT '',
  created_at TEXT,
  created_iso TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_channel_id ON chat_messages(channel, id);`);
console.log('table', db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='chat_messages'").all());
console.log('count', db.prepare('SELECT COUNT(*) AS n FROM chat_messages').get());
db.close();

// time: real 2026-12-26T13:03:20.208Z  |  warped 2026-12-26T13:03:20.906Z (+00:00:00.519)  |  5.0x  |  saved 0.519s  |  real 00:00:00.260  |  modelled 00:00:00.779  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
