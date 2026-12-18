// Bug DB helper — infinity_memory/bugs.db (auto-fix tracker)
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const ROOT = 'F:\\Users\\User\\airflow_migration_project';
const BUGS_DB = path.join(ROOT, 'infinity_memory', 'bugs.db');

function ensureBugsDb() {
  const dir = path.dirname(BUGS_DB);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(BUGS_DB);
  db.exec(`
    CREATE TABLE IF NOT EXISTS bugs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fingerprint TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      detail TEXT DEFAULT '',
      source TEXT DEFAULT 'manual',
      severity TEXT DEFAULT 'medium',
      status TEXT DEFAULT 'open',
      auto_fixable INTEGER DEFAULT 1,
      fix_action TEXT DEFAULT '',
      fix_result TEXT DEFAULT '',
      first_seen TEXT,
      last_seen TEXT,
      fixed_at TEXT,
      occurrences INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS auto_fix_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT,
      finished_at TEXT,
      checked INTEGER DEFAULT 0,
      found INTEGER DEFAULT 0,
      fixed INTEGER DEFAULT 0,
      failed INTEGER DEFAULT 0,
      log TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS bug_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bug_id INTEGER,
      event TEXT,
      detail TEXT DEFAULT '',
      created_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_bugs_status ON bugs(status);
    CREATE INDEX IF NOT EXISTS idx_bugs_fp ON bugs(fingerprint);
  `);
  return db;
}

function nowIso() { return new Date().toISOString(); }

function fingerprint(title, source) {
  return String(source || 'manual') + '::' + String(title || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
}

function reportBug(dbIn, { title, detail, source, severity, autoFixable, fixAction }) {
  const db = dbIn || ensureBugsDb();
  const close = !dbIn;
  try {
    const t = String(title || '').trim();
    if (!t) return { ok: false, error: 'title required' };
    const fp = fingerprint(t, source);
    const sev = String(severity || 'medium');
    const src = String(source || 'manual');
    const detailS = String(detail || '').slice(0, 4000);
    const fixable = autoFixable === false || autoFixable === 0 ? 0 : 1;
    const action = String(fixAction || '');
    const existing = db.prepare('SELECT id, status, occurrences FROM bugs WHERE fingerprint = ?').get(fp);
    if (existing) {
      db.prepare(`UPDATE bugs SET occurrences = occurrences + 1, last_seen = ?,
        detail = CASE WHEN ? != '' THEN ? ELSE detail END,
        status = CASE WHEN status = 'fixed' THEN 'open' ELSE status END,
        fixed_at = CASE WHEN status = 'fixed' THEN NULL ELSE fixed_at END
        WHERE id = ?`).run(nowIso(), detailS, detailS, existing.id);
      db.prepare('INSERT INTO bug_events(bug_id,event,detail,created_at) VALUES (?,?,?,?)')
        .run(existing.id, 'reopened_or_counted', detailS.slice(0, 500), nowIso());
      return { ok: true, id: existing.id, fingerprint: fp, isNew: false, status: 'open' };
    }
    const r = db.prepare(`INSERT INTO bugs
      (fingerprint, title, detail, source, severity, status, auto_fixable, fix_action, first_seen, last_seen, occurrences)
      VALUES (?,?,?,?,?,'open',?,?,?, ?, 1)`)
      .run(fp, t, detailS, src, sev, fixable, action, nowIso(), nowIso());
    const id = Number(r.lastInsertRowid);
    db.prepare('INSERT INTO bug_events(bug_id,event,detail,created_at) VALUES (?,?,?,?)')
      .run(id, 'opened', detailS.slice(0, 500), nowIso());
    return { ok: true, id, fingerprint: fp, isNew: true, status: 'open' };
  } finally {
    if (close) try { db.close(); } catch (e) {}
  }
}

function markFixed(dbIn, id, result) {
  const db = dbIn || ensureBugsDb();
  const close = !dbIn;
  try {
    db.prepare(`UPDATE bugs SET status='fixed', fixed_at=?, fix_result=? WHERE id=?`)
      .run(nowIso(), String(result || 'auto-fixed').slice(0, 2000), id);
    db.prepare('INSERT INTO bug_events(bug_id,event,detail,created_at) VALUES (?,?,?,?)')
      .run(id, 'fixed', String(result || ''), nowIso());
    return { ok: true, id };
  } finally {
    if (close) try { db.close(); } catch (e) {}
  }
}

function listBugs(dbIn, { status, limit } = {}) {
  const db = dbIn || ensureBugsDb();
  const close = !dbIn;
  try {
    const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);
    if (status) {
      return db.prepare('SELECT * FROM bugs WHERE status = ? ORDER BY last_seen DESC LIMIT ?').all(String(status), lim);
    }
    return db.prepare(`SELECT * FROM bugs ORDER BY
      CASE status WHEN 'open' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END,
      last_seen DESC LIMIT ?`).all(lim);
  } finally {
    if (close) try { db.close(); } catch (e) {}
  }
}

function bugStats(dbIn) {
  const db = dbIn || ensureBugsDb();
  const close = !dbIn;
  try {
    const row = db.prepare(`SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) AS open,
      SUM(CASE WHEN status='fixed' THEN 1 ELSE 0 END) AS fixed,
      SUM(CASE WHEN status='open' AND auto_fixable=1 THEN 1 ELSE 0 END) AS auto_fixable_open
      FROM bugs`).get();
    const lastRun = db.prepare('SELECT * FROM auto_fix_runs ORDER BY id DESC LIMIT 1').get() || null;
    return {
      total: row.total || 0,
      open: row.open || 0,
      fixed: row.fixed || 0,
      auto_fixable_open: row.auto_fixable_open || 0,
      last_run: lastRun
    };
  } finally {
    if (close) try { db.close(); } catch (e) {}
  }
}

module.exports = {
  BUGS_DB,
  ensureBugsDb,
  reportBug,
  markFixed,
  listBugs,
  bugStats,
  fingerprint
};

if (require.main === module) {
  const db = ensureBugsDb();
  const s = bugStats(db);
  console.log('BUGS_DB_OK', BUGS_DB, JSON.stringify(s));
  db.close();
}

// time: real 2026-12-16T04:04:04.501Z  |  warped 2026-12-16T04:04:25.838Z (+00:00:13.121)  |  5.0x  |  saved 13.121s  |  real 00:00:06.561  |  modelled 00:00:19.682  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
