'use strict';
/**
 * AI HTML/local error scanner
 * Scans pages/*.html via bot_vscode_sim/ai_process.py
 * Writes infinity_memory/html_check_report.json for the home page widget.
 * Fix/open history → E:\whoisthis_db\ai_html_check.db (SQLite)
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = 'F:\\Users\\User\\airflow_migration_project';
const PAGES = path.join(ROOT, 'pages');
const VENV_PY = path.join(ROOT, '.venv', 'Scripts', 'python.exe');
const AI_ENGINE = path.join(ROOT, 'bot_vscode_sim', 'ai_process.py');
const OUT = path.join(ROOT, 'infinity_memory', 'html_check_report.json');
const E_DB_DIR = 'E:\\whoisthis_db';
const E_DB = path.join(E_DB_DIR, 'ai_html_check.db');

function dualNow() {
  const now = new Date();
  const z = (off) => new Date(now.getTime() + off * 3600000).toISOString().slice(0, 19).replace('T', ' ');
  return {
    utc_plus_7: z(7),
    utc_minus_5: z(-5),
    utc_minus_4: z(-4),
    iso: now.toISOString()
  };
}

function issueKey(file, sev, msg) {
  const m = String(msg || '')
    .replace(/\s+/g, ' ')
    .replace(/line\s+\d+/gi, 'line N')
    .trim()
    .slice(0, 200);
  return file + '|' + sev + '|' + m;
}

function ensureDb() {
  fs.mkdirSync(E_DB_DIR, { recursive: true });
  const db = new DatabaseSync(E_DB);
  db.exec(`
    CREATE TABLE IF NOT EXISTS issues (
      fingerprint TEXT PRIMARY KEY,
      file TEXT NOT NULL,
      line INTEGER DEFAULT 1,
      sev TEXT NOT NULL,
      msg TEXT NOT NULL,
      first_seen TEXT NOT NULL,
      last_seen TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      fixed_at TEXT,
      open_scans INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS fix_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fingerprint TEXT NOT NULL,
      file TEXT NOT NULL,
      line INTEGER DEFAULT 1,
      sev TEXT NOT NULL,
      msg TEXT NOT NULL,
      first_seen TEXT,
      fixed_at TEXT NOT NULL,
      duration_ms INTEGER,
      trigger TEXT DEFAULT 'scan'
    );
    CREATE TABLE IF NOT EXISTS scan_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scanned_at TEXT NOT NULL,
      status TEXT NOT NULL,
      errors INTEGER DEFAULT 0,
      warnings INTEGER DEFAULT 0,
      scanned INTEGER DEFAULT 0,
      fixed_count INTEGER DEFAULT 0,
      new_count INTEGER DEFAULT 0,
      open_count INTEGER DEFAULT 0,
      duration_ms INTEGER DEFAULT 0,
      trigger TEXT DEFAULT 'scan'
    );
    CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(status);
    CREATE INDEX IF NOT EXISTS idx_fix_history_fixed ON fix_history(fixed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_scan_runs_at ON scan_runs(scanned_at DESC);
  `);
  return db;
}

/**
 * Diff current issues vs previous open set → write history.
 * Returns { fixed, new, open, history }
 */
function trackHistory(currentIssues, reportStatus, scanned, errors, warnings, durationMs, trigger) {
  const now = new Date().toISOString();
  let db;
  try {
    db = ensureDb();
  } catch (e) {
    return { fixed: [], created: [], open: currentIssues.length, error: e.message, db_path: E_DB };
  }

  try {
    const prevOpen = db.prepare(
      'SELECT fingerprint, file, line, sev, msg, first_seen, last_seen FROM issues WHERE status = ?'
    ).all('open');

    const prevMap = new Map(prevOpen.map(r => [r.fingerprint, r]));
    const curMap = new Map();
    for (const is of currentIssues) {
      const fp = issueKey(is.file, is.sev, is.msg);
      if (!curMap.has(fp)) curMap.set(fp, is);
    }

    const upsert = db.prepare(`
      INSERT INTO issues (fingerprint, file, line, sev, msg, first_seen, last_seen, status, fixed_at, open_scans)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'open', NULL, 1)
      ON CONFLICT(fingerprint) DO UPDATE SET
        file = excluded.file,
        line = excluded.line,
        sev = excluded.sev,
        msg = excluded.msg,
        last_seen = excluded.last_seen,
        status = 'open',
        fixed_at = NULL,
        open_scans = open_scans + 1
    `);
    const insertFix = db.prepare(`
      INSERT INTO fix_history (fingerprint, file, line, sev, msg, first_seen, fixed_at, duration_ms, trigger)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const markFixed = db.prepare(`
      UPDATE issues SET status = 'fixed', fixed_at = ?, last_seen = ?
      WHERE fingerprint = ? AND status = 'open'
    `);

    let newCount = 0;
    const created = [];

    for (const [fp, is] of curMap) {
      const existed = prevMap.has(fp);
      upsert.run(fp, is.file, is.line || 1, is.sev, String(is.msg || '').slice(0, 500), now, now);
      if (!existed) {
        newCount++;
        created.push({ fingerprint: fp, file: is.file, line: is.line || 1, sev: is.sev, msg: is.msg });
      }
    }

    const fixed = [];
    for (const [fp, row] of prevMap) {
      if (curMap.has(fp)) continue;
      markFixed.run(now, now, fp);
      let durationMsFix = null;
      if (row.first_seen) {
        const t0 = Date.parse(row.first_seen);
        if (Number.isFinite(t0)) durationMsFix = Math.max(0, Date.now() - t0);
      }
      insertFix.run(
        fp, row.file, row.line || 1, row.sev, row.msg,
        row.first_seen || now, now, durationMsFix, trigger || 'scan'
      );
      fixed.push({
        fingerprint: fp,
        file: row.file,
        line: row.line || 1,
        sev: row.sev,
        msg: row.msg,
        first_seen: row.first_seen,
        fixed_at: now,
        duration_ms: durationMsFix
      });
    }

    const openCount = db.prepare("SELECT COUNT(*) AS n FROM issues WHERE status='open'").get().n;

    db.prepare(`
      INSERT INTO scan_runs (scanned_at, status, errors, warnings, scanned, fixed_count, new_count, open_count, duration_ms, trigger)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(now, reportStatus, errors, warnings, scanned, fixed.length, newCount, openCount, durationMs, trigger || 'scan');

    // prune old runs (keep 500)
    db.prepare(`
      DELETE FROM scan_runs WHERE id NOT IN (
        SELECT id FROM scan_runs ORDER BY id DESC LIMIT 500
      )
    `).run();

    return {
      fixed,
      created,
      open: openCount,
      new_count: newCount,
      fixed_count: fixed.length,
      db_path: E_DB
    };
  } catch (e) {
    return { fixed: [], created: [], open: currentIssues.length, error: e.message, db_path: E_DB };
  } finally {
    try { db.close(); } catch (_) {}
  }
}

function readHistorySummary(limit) {
  try {
    if (!fs.existsSync(E_DB)) return { db: E_DB, exists: false, fixes: [], runs: [], open: 0 };
    const db = ensureDb();
    try {
      const lim = Math.min(Math.max(Number(limit) || 20, 1), 200);
      const open = db.prepare("SELECT COUNT(*) AS n FROM issues WHERE status='open'").get().n;
      const totalFixed = db.prepare('SELECT COUNT(*) AS n FROM fix_history').get().n;
      const totalOpenEver = db.prepare('SELECT COUNT(*) AS n FROM issues').get().n;
      const fixes = db.prepare(
        'SELECT id, fingerprint, file, line, sev, msg, first_seen, fixed_at, duration_ms FROM fix_history ORDER BY id DESC LIMIT ?'
      ).all(lim);
      const runs = db.prepare(
        'SELECT id, scanned_at, status, errors, warnings, scanned, fixed_count, new_count, open_count, duration_ms, trigger FROM scan_runs ORDER BY id DESC LIMIT ?'
      ).all(lim);
      const recentOpen = db.prepare(
        'SELECT fingerprint, file, line, sev, msg, first_seen, last_seen, open_scans FROM issues WHERE status = ? ORDER BY last_seen DESC LIMIT ?'
      ).all('open', lim);
      return {
        db: E_DB,
        exists: true,
        open,
        total_fixed: totalFixed,
        tracked: totalOpenEver,
        fixes,
        runs,
        open_issues: recentOpen
      };
    } finally {
      try { db.close(); } catch (_) {}
    }
  } catch (e) {
    return { db: E_DB, exists: false, error: e.message, fixes: [], runs: [], open: 0 };
  }
}

function analyzeFile(abs) {
  if (!fs.existsSync(VENV_PY) || !fs.existsSync(AI_ENGINE)) {
    return {
      file: path.relative(ROOT, abs).replace(/\\/g, '/'),
      status: 'ERROR',
      error: 'AI engine / venv python not found',
      errors: 1, warnings: 0, issues: [{ sev: 'error', line: 1, msg: 'engine missing' }],
      checks: [], lines: 0, bytes: 0, todos: []
    };
  }
  const r = spawnSync(VENV_PY, [AI_ENGINE, abs], {
    encoding: 'utf8',
    timeout: 60000,
    windowsHide: true
  });
  const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
  const raw = (r.stdout || '').trim();
  if (r.error) {
    return { file: rel, status: 'ERROR', error: r.error.message, errors: 1, warnings: 0, issues: [{ sev: 'error', line: 1, msg: r.error.message }], checks: [], lines: 0, bytes: 0, todos: [] };
  }
  let report;
  try {
    report = JSON.parse(raw);
  } catch (e) {
    return {
      file: rel, status: 'ERROR',
      error: 'bad AI JSON: ' + (raw.slice(0, 200) || e.message),
      errors: 1, warnings: 0,
      issues: [{ sev: 'error', line: 1, msg: 'AI engine returned non-JSON' }],
      checks: [], lines: 0, bytes: 0, todos: []
    };
  }
  report.file = rel;
  if (report.errors == null) report.errors = (report.issues || []).filter(i => i.sev === 'error').length;
  if (report.warnings == null) report.warnings = (report.issues || []).filter(i => i.sev === 'warn').length;
  return report;
}

function listHtml() {
  if (!fs.existsSync(PAGES)) return [];
  return fs.readdirSync(PAGES)
    .filter(f => /\.html?$/i.test(f))
    .map(f => path.join(PAGES, f))
    .sort();
}

function scan(opts) {
  opts = opts || {};
  const trigger = opts.trigger || 'scan';
  const t0 = Date.now();
  const files = listHtml();
  const results = [];
  let errors = 0, warnings = 0, failFiles = 0, passFiles = 0;

  for (const abs of files) {
    const rep = analyzeFile(abs);
    results.push(rep);
    errors += rep.errors || 0;
    warnings += rep.warnings || 0;
    if (rep.status === 'PASS') passFiles++;
    else failFiles++;
  }

  const flat = [];
  for (const r of results) {
    for (const is of (r.issues || [])) {
      if (is.sev === 'error' || is.sev === 'warn') {
        flat.push({ file: r.file, line: is.line || 1, sev: is.sev, msg: String(is.msg || '').slice(0, 240) });
      }
    }
  }
  flat.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'error' ? -1 : 1));

  const status = errors > 0 ? 'FAIL' : (warnings > 0 ? 'WARN' : 'PASS');
  const duration = Date.now() - t0;
  const history = trackHistory(flat, status, results.length, errors, warnings, duration, trigger);
  const hist = readHistorySummary(20);

  const report = {
    ok: true,
    status,
    engine: 'ai_process.py',
    scanned: results.length,
    pass: passFiles,
    fail: failFiles,
    errors,
    warnings,
    duration_ms: duration,
    dual_time: dualNow(),
    scanned_at: new Date().toISOString(),
    summary: status === 'PASS'
      ? (results.length + ' html clean')
      : (errors + ' error(s) · ' + warnings + ' warning(s) in ' + results.length + ' files'),
    // fix history from E: DB
    history: {
      db: E_DB,
      open: history.open != null ? history.open : hist.open,
      fixed_count: history.fixed_count || 0,
      new_count: history.new_count || 0,
      total_fixed: hist.total_fixed || 0,
      fixed: (history.fixed || []).slice(0, 20),
      recent_fixes: (hist.fixes || []).slice(0, 20),
      last_runs: (hist.runs || []).slice(0, 5)
    },
    issues: flat.slice(0, 80),
    files: results.map(r => ({
      file: r.file,
      status: r.status,
      errors: r.errors || 0,
      warnings: r.warnings || 0,
      lines: r.lines || 0,
      todos: (r.todos || []).length,
      checks: (r.checks || []).map(c => ({ check: c.check, status: c.status, detail: c.detail || '' })),
      issues: (r.issues || []).slice(0, 30)
    }))
  };

  if (history.error) report.history.error = history.error;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2), 'utf8');
  return report;
}

if (require.main === module) {
  try {
    const triggerArg = process.argv.find(a => a.startsWith('--trigger='));
    const trigger = triggerArg ? triggerArg.split('=')[1] : 'cli';
    const rep = scan({ trigger });
    console.log('AI_HTML_SCAN ' + rep.status +
      ' files=' + rep.scanned +
      ' pass=' + rep.pass +
      ' fail=' + rep.fail +
      ' errors=' + rep.errors +
      ' warnings=' + rep.warnings +
      ' fixed=' + (rep.history ? rep.history.fixed_count : 0) +
      ' open=' + (rep.history ? rep.history.open : '?') +
      ' db=' + (rep.history ? rep.history.db : '?') +
      ' ms=' + rep.duration_ms);
    if (rep.history && rep.history.fixed && rep.history.fixed.length) {
      for (const f of rep.history.fixed.slice(0, 10)) {
        console.log('FIXED ' + f.file + ':' + f.line + ' ' + f.sev + ' ' + f.msg);
      }
    }
    for (const is of rep.issues.slice(0, 15)) {
      console.log((is.sev === 'error' ? 'ERR ' : 'WARN') + ' ' + is.file + ':' + is.line + ' ' + is.msg);
    }
    process.exit(rep.errors > 0 ? 1 : 0);
  } catch (e) {
    console.error('AI_HTML_SCAN_FATAL', e);
    process.exit(2);
  }
}

module.exports = {
  scan,
  analyzeFile,
  listHtml,
  trackHistory,
  readHistorySummary,
  issueKey,
  OUT,
  E_DB
};

// time: real 2026-12-16T04:04:04.458Z  |  warped 2026-12-16T04:04:25.710Z (+00:00:13.036)  |  5.0x  |  saved 13.036s  |  real 00:00:06.518  |  modelled 00:00:19.554  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
