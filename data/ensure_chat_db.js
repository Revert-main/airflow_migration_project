const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('F:\\Users\\User\\airflow_migration_project\\infinity_memory\\sara_sql.db');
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

// time: real 2026-11-25T08:34:05.273Z  |  warped 2026-11-25T08:34:48.604Z (+00:00:02.049)  |  5.0x  |  saved 2.049s  |  real 00:00:01.025  |  modelled 00:00:03.075  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
