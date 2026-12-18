// Auto-fix runner — detect common project bugs → bugs.db → apply safe fixes
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const bugDb = require('./bug_db.js');

const ROOT = 'F:\\Users\\User\\airflow_migration_project';
const logLines = [];

function log(s) {
  logLines.push(s);
  console.log(s);
}

function runNode(script) {
  const r = spawnSync(process.execPath, [script], {
    cwd: ROOT, encoding: 'utf8', windowsHide: true, timeout: 60000
  });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  return { ok: r.status === 0, out, status: r.status };
}

function runPs1(script) {
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
    cwd: ROOT, encoding: 'utf8', windowsHide: true, timeout: 120000
  });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  return { ok: r.status === 0, out, status: r.status };
}

function fileExists(rel) {
  return fs.existsSync(path.join(ROOT, rel));
}

const CHECKS = [
  {
    id: 'server-syntax',
    title: 'server.cjs syntax error',
    source: 'auto',
    severity: 'critical',
    fixAction: 'report-only',
    check() {
      const r = spawnSync(process.execPath, ['--check', path.join(ROOT, 'chocolate_server', 'server.cjs')], {
        encoding: 'utf8', windowsHide: true, timeout: 30000
      });
      if (r.status === 0) return null;
      return { detail: ((r.stderr || '') + (r.stdout || '')).trim().slice(0, 2000) };
    }
  },
  {
    id: 'whoisthis-inline',
    title: 'whoisthis.html inline script broken',
    source: 'auto',
    severity: 'high',
    fixAction: 'report-only',
    check() {
      if (!fileExists('data/check_who_js.js')) return null;
      const r = runNode('data/check_who_js.js');
      if (r.ok && /SCRIPT_1_OK/.test(r.out)) return null;
      return { detail: r.out.slice(0, 2000) };
    }
  },
  {
    id: 'home-page',
    title: 'home page (/) missing or broken content',
    source: 'auto',
    severity: 'high',
    fixAction: 'report-only',
    check() {
      const p = path.join(ROOT, 'pages', 'whatisthis.html');
      if (!fs.existsSync(p)) return { detail: 'missing ' + p };
      const body = fs.readFileSync(p, 'utf8');
      const has5 = body.includes('5%');
      const hasThai = body.includes('ระบบกำลังสร้าง');
      const hasEn = body.includes('open preview before launch');
      const no72 = !body.includes('72%');
      if (has5 && hasThai && hasEn && no72) return null;
      return {
        detail: 'has5=' + has5 + ' thai=' + hasThai + ' en=' + hasEn + ' no72=' + no72 +
          ' file=' + p
      };
    }
  },
  {
    id: 'backup-missing',
    title: 'E:\\whoisthis_db backup missing',
    source: 'auto',
    severity: 'medium',
    fixAction: 'data/backup_whoisthis_db.ps1',
    check() {
      const bak = path.join(ROOT, 'infinity_memory', 'backup_whoisthis_db');
      if (fs.existsSync(bak) && fs.readdirSync(bak).length > 0) return null;
      return { detail: 'backup folder empty or missing: ' + bak };
    },
    fix() {
      if (!fileExists('data/backup_whoisthis_db.ps1')) return { ok: false, result: 'backup script missing' };
      const r = runPs1('data/backup_whoisthis_db.ps1');
      return { ok: r.ok, result: r.out.slice(-1500) };
    }
  },
  {
    id: 'chat-db-table',
    title: 'chat_messages table missing in sara_sql.db',
    source: 'auto',
    severity: 'high',
    fixAction: 'data/ensure_chat_db.js',
    check() {
      if (!fileExists('data/ensure_chat_db.js')) return null;
      const r = runNode('data/ensure_chat_db.js');
      if (r.ok) return null;
      return { detail: r.out.slice(0, 2000) };
    },
    fix() {
      const r = runNode('data/ensure_chat_db.js');
      return { ok: r.ok, result: r.out.slice(-1500) };
    }
  },
  {
    id: 'github-db',
    title: 'github_repos.db missing or unreadable',
    source: 'auto',
    severity: 'low',
    fixAction: 'report-only',
    check() {
      const p = path.join(ROOT, 'infinity_memory', 'github_repos.db');
      if (!fs.existsSync(p)) return { detail: 'missing ' + p };
      if (!fileExists('data/inspect_github_db.js')) return null;
      const r = runNode('data/inspect_github_db.js');
      if (r.ok) return null;
      return { detail: r.out.slice(0, 2000) };
    }
  },
  {
    id: 'sara-kit',
    title: 'sara-kit.js syntax error',
    source: 'auto',
    severity: 'high',
    fixAction: 'report-only',
    check() {
      const r = spawnSync(process.execPath, ['--check', path.join(ROOT, 'pages', 'sara-kit.js')], {
        encoding: 'utf8', windowsHide: true, timeout: 15000
      });
      if (r.status === 0) return null;
      return { detail: ((r.stderr || '') + (r.stdout || '')).trim().slice(0, 2000) };
    }
  },
  {
    id: 'port80-listen',
    title: 'server not listening on :80',
    source: 'auto',
    severity: 'critical',
    fixAction: 'data/restart_server.ps1',
    check() {
      const r = runPs1('data/probe_port80.ps1');
      if (r.ok) return null;
      if (!fileExists('data/probe_port80.ps1')) {
        // fallback probe via node
        return { detail: 'probe script missing — run restart manually' };
      }
      return { detail: r.out.slice(0, 1500) || 'port 80 not ready' };
    },
    fix() {
      if (!fileExists('data/restart_server.ps1')) return { ok: false, result: 'restart_server.ps1 missing' };
      const r = runPs1('data/restart_server.ps1');
      return { ok: r.ok, result: r.out.slice(-1500) };
    }
  }
];

function autoFix() {
  const db = bugDb.ensureBugsDb();
  const started = new Date().toISOString();
  let found = 0, fixed = 0, failed = 0;
  log('AUTO_FIX start ' + started);

  for (const c of CHECKS) {
    let hit = null;
    try {
      hit = c.check();
    } catch (e) {
      hit = { detail: 'check threw: ' + e.message };
    }
    if (!hit) {
      // heal: close any open bug whose title matches this check
      try {
        const open = db.prepare(
          `SELECT id FROM bugs WHERE status='open' AND title = ?`
        ).get(c.title);
        if (open) {
          bugDb.markFixed(db, open.id, 'check passed · healed');
          log('HEAL ' + c.id + ' closed bug id=' + open.id);
        }
      } catch (e) { /* soft */ }
      log('OK  ' + c.id);
      continue;
    }
    found++;
    const rep = bugDb.reportBug(db, {
      title: c.title,
      detail: hit.detail || '',
      source: c.source,
      severity: c.severity,
      autoFixable: c.fixAction !== 'report-only',
      fixAction: c.fixAction
    });
    log('BUG ' + c.id + ' id=' + rep.id + ' · ' + (hit.detail || '').split('\n')[0]);

    if (typeof c.fix === 'function') {
      try {
        const fr = c.fix();
        if (fr && fr.ok) {
          bugDb.markFixed(db, rep.id, fr.result || 'auto-fixed by ' + c.id);
          fixed++;
          log('FIX ' + c.id + ' OK');
        } else {
          failed++;
          log('FIX ' + c.id + ' FAIL · ' + ((fr && fr.result) || 'no result'));
          bugDb.reportBug(db, {
            title: c.title + ' (auto-fix failed)',
            detail: (fr && fr.result) || '',
            source: 'auto-fix-fail',
            severity: c.severity,
            autoFixable: false,
            fixAction: 'manual'
          });
        }
      } catch (e) {
        failed++;
        log('FIX ' + c.id + ' ERR · ' + e.message);
      }
    } else {
      failed++;
      log('FIX ' + c.id + ' skipped (report-only)');
    }
  }

  const finished = new Date().toISOString();
  const summary = bugDb.bugStats(db);
  db.prepare(`INSERT INTO auto_fix_runs(started_at, finished_at, checked, found, fixed, failed, log)
    VALUES (?,?,?,?,?,?,?)`)
    .run(started, finished, CHECKS.length, found, fixed, failed, logLines.join('\n').slice(0, 20000));
  db.close();

  log('AUTO_FIX done · checked=' + CHECKS.length + ' found=' + found +
    ' fixed=' + fixed + ' failed=' + failed +
    ' open_total=' + summary.open);
  return { ok: true, checked: CHECKS.length, found, fixed, failed, open: summary.open, log: logLines };
}

if (require.main === module) {
  const r = autoFix();
  process.exit(r.found > 0 && r.fixed < r.found && r.failed > 0 ? 1 : 0);
}

module.exports = { autoFix, CHECKS };

// time: real 2026-12-16T04:04:04.491Z  |  warped 2026-12-16T04:04:25.809Z (+00:00:13.103)  |  5.0x  |  saved 13.103s  |  real 00:00:06.551  |  modelled 00:00:19.654  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
