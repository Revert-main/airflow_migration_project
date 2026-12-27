'use strict';
/*
 * Airflow file guard - REACTIVE integrity check.
 *
 * Deployed to the Windows host at:
 *   C:\Users\User\airflow_migration_project\chocolate_server\airflow_file_guard.js
 *
 * It does NOT scan continuously. It runs when /api/airflow/run raises an
 * error, or when invoked by hand:  node airflow_file_guard.js diagnose
 *
 * For every critical Airflow file it:
 *   1. checks the configured (legacy) path,
 *   2. searches every fixed drive plus configurable extra roots for the file
 *      that moved,
 *   3. compares size / mtime / sha256 against a stored baseline,
 *   4. when bytes or timestamp differ, syntax-checks the code itself
 *      (Python AST, node --check, PE header + --version for executables).
 *
 * Output: airflow_file_guard.report.json (latest) and a JSON object on stdout.
 * Baseline: airflow_file_guard.baseline.json (created on first run).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const HERE = __dirname;
const BASELINE_FILE = path.join(HERE, 'airflow_file_guard.baseline.json');
const REPORT_FILE = path.join(HERE, 'airflow_file_guard.report.json');
const ROOTS_FILE = path.join(HERE, 'airflow_file_guard.roots.json');

// The paths the toolkit historically used. `tail` is what we look for when
// the whole directory tree was moved to another drive.
const EXPECTED = [
  { key: 'venv_python', legacy: 'E:\\airflow_venv\\Scripts\\python.exe',
    tail: 'airflow_venv\\Scripts\\python.exe', rel: 'python.exe', check: 'python' },
  { key: 'airflow_exe', legacy: 'E:\\airflow_venv\\Scripts\\airflow.exe',
    tail: 'airflow_venv\\Scripts\\airflow.exe', rel: 'airflow.exe', check: 'exe' },
  { key: 'scanner', legacy: 'E:\\github_extract\\airflow_migration_project\\airflow_migration_scanner.py',
    tail: 'airflow_migration_scanner.py',
    rel: 'airflow_migration_project\\airflow_migration_scanner.py', check: 'python' },
  { key: 'dagbag', legacy: 'E:\\github_extract\\check_dagbag.py',
    tail: 'check_dagbag.py', rel: 'check_dagbag.py', check: 'python' },
  { key: 'sample_csv', legacy: 'E:\\github_extract\\airflow_migration_project\\data\\usa_names.csv',
    tail: 'usa_names.csv', rel: 'airflow_migration_project\\data\\usa_names.csv', check: 'data' },
];

// Known project roots are probed before any recursive walk. They are cheap
// and cover the measured 2026-11-22 drive move (E: -> D: / F:).
const FAST_ROOTS = [
  'D:\\airflow_venv\\Scripts',
  'D:\\github_extract',
  'D:\\airflow_migration_project',
  'C:\\Users\\User\\airflow_migration_project',
  'C:\\Users\\User\\airflow_migration_project\\data',
  'E:\\airflow_migration_project',
];

const SKIP_DIRS = new Set([
  'node_modules', '.git', '__pycache__', '.venv', 'site-packages',
  'Windows', 'Program Files', 'Program Files (x86)', '$Recycle.Bin',
  'System32', 'AppData', '.cache',
]);

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return fallback; }
}

function driveRoots() {
  const out = [];
  for (let i = 0; i < 26; i++) {
    const d = String.fromCharCode(65 + i) + ':\\';
    try { if (fs.existsSync(d)) out.push(d); } catch (e) {}
  }
  return out;
}

function extraRoots() {
  const cfg = readJson(ROOTS_FILE, { roots: [] });
  return Array.isArray(cfg.roots) ? cfg.roots.filter(p => typeof p === 'string' && p) : [];
}

function fileInfo(p) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return null;
    let hash = null;
    try {
      const h = crypto.createHash('sha256');
      const fd = fs.openSync(p, 'r');
      const buf = Buffer.alloc(1 << 16);
      let n;
      while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.slice(0, n));
      fs.closeSync(fd);
      hash = h.digest('hex');
    } catch (e) { hash = 'hash_error:' + e.message; }
    return {
      path: p,
      size: st.size,
      mtime: st.mtime.toISOString(),
      mtime_ms: st.mtimeMs,
      sha256: hash,
    };
  } catch (e) { return null; }
}

// Bounded walk by basename. Depth and directory count are capped so a guard
// call can never turn into a whole-disk crawl.
function walkForName(root, base, maxDepth, budget) {
  const found = [];
  const stack = [{ p: root, d: 0 }];
  while (stack.length && budget.left > 0 && found.length < 12) {
    const cur = stack.pop();
    budget.left--;
    if (cur.d > maxDepth) continue;
    let entries;
    try { entries = fs.readdirSync(cur.p, { withFileTypes: true }); }
    catch (e) { continue; }
    for (const e of entries) {
      if (budget.left <= 0) break;
      const full = path.join(cur.p, e.name);
      if (e.isFile() && e.name.toLowerCase() === base) {
        const info = fileInfo(full);
        if (info) found.push(info);
      } else if (e.isDirectory() && !SKIP_DIRS.has(e.name) && cur.d < maxDepth) {
        stack.push({ p: full, d: cur.d + 1 });
      }
    }
  }
  return found;
}

function findCandidates(spec) {
  const base = path.basename(spec.tail);
  const byPath = [];
  const seen = new Set();
  const add = (p) => {
    if (seen.has(p.toLowerCase())) return;
    seen.add(p.toLowerCase());
    const info = fileInfo(p);
    if (info) byPath.push(info);
  };

  add(spec.legacy);
  for (const root of driveRoots()) add(path.join(root, spec.tail));
  for (const root of FAST_ROOTS.concat(extraRoots())) {
    add(path.join(root, spec.tail));
    add(path.join(root, spec.rel || base));
    add(path.join(root, base));
  }

  // Recursive fallback only when the cheap probes found nothing.
  if (byPath.length === 0) {
    const budget = { left: 4000 };
    for (const root of driveRoots().concat(FAST_ROOTS, extraRoots())) {
      for (const hit of walkForName(root, base, 4, budget)) {
        if (!seen.has(hit.path.toLowerCase())) {
          seen.add(hit.path.toLowerCase());
          byPath.push(hit);
        }
      }
      if (byPath.length >= 8) break;
    }
  }
  return byPath;
}

function run(bin, args, timeout) {
  try {
    const r = spawnSync(bin, args,
      { encoding: 'utf8', timeout: timeout || 20000, windowsHide: true });
    return {
      status: r.status,
      text: ((r.stdout || '') + (r.stderr || '')).trim(),
      error: r.error ? String(r.error.message) : '',
    };
  } catch (e) { return { status: -1, text: '', error: String(e.message) }; }
}

// A moved venv often still points at its old base interpreter. Probe and pick
// the first Python that actually starts before trusting it with a syntax check.
function pythonEngine(preferred) {
  const candidates = [preferred, 'C:\\Python314\\python.exe', 'python'].filter(Boolean);
  for (const bin of candidates) {
    const r = run(bin, ['--version'], 12000);
    if (r.status === 0 && /\d+\.\d+/.test(r.text)) return bin;
  }
  return candidates[candidates.length - 1] || 'python';
}

function checkCode(spec, info, pythonBin) {
  if (!info) return { usable: false, reason: 'no file' };
  const p = info.path;
  const ext = path.extname(p).toLowerCase();

  if (ext === '.exe') {
    let header = '';
    try { header = fs.readFileSync(p).slice(0, 2).toString('latin1'); } catch (e) {}
    if (header !== 'MZ') return { usable: false, detail: 'not a PE binary (missing MZ)' };
    const direct = run(p, ['--version'], 20000);
    const ok = direct.status === 0 || /\d+\.\d+/.test(direct.text);
    const result = {
      usable: ok,
      engine: p,
      detail: direct.text.slice(0, 200) || ('exit ' + direct.status),
    };
    // pip-generated console scripts embed the interpreter path and break when
    // the venv moves. Prove the module still runs through python -m as well.
    if (!ok && spec.key === 'airflow_exe') {
      const py = pythonEngine(pythonBin);
      const viaModule = run(py, ['-m', 'airflow', 'version'], 60000);
      result.module_engine = py;
      result.module_usable = viaModule.status === 0 && /\d+\.\d+/.test(viaModule.text);
      result.module_detail = viaModule.text.split(/\r?\n/).filter(Boolean).slice(-1)[0] || ('exit ' + viaModule.status);
      result.usable = result.module_usable;
    }
    return result;
  }

  if (ext === '.py') {
    const bin = pythonEngine(pythonBin);
    const r = run(bin, ['-c',
      "import ast,sys; ast.parse(open(sys.argv[1], encoding='utf-8').read())", p], 20000);
    return {
      usable: r.status === 0,
      engine: bin,
      detail: r.status === 0 ? 'python AST parse OK'
        : (r.error || r.text || ('exit ' + r.status)).slice(0, 600),
    };
  }

  if (ext === '.js' || ext === '.cjs') {
    const r = run(process.execPath, ['--check', p], 20000);
    return {
      usable: r.status === 0,
      engine: 'node --check',
      detail: r.status === 0 ? 'syntax OK'
        : (r.error || r.text || ('exit ' + r.status)).slice(0, 600),
    };
  }
  return { usable: true, detail: 'data file, no syntax check' };
}

function compare(info, base) {
  if (!base) return { baseline: 'none', size_match: null, mtime_match: null, hash_match: null };
  return {
    baseline: base.path,
    size_match: info.size === base.size,
    mtime_match: info.mtime === base.mtime,
    hash_match: info.sha256 === base.sha256,
  };
}

function diagnose() {
  const baseline = readJson(BASELINE_FILE, null);
  const entries = {};
  for (const spec of EXPECTED) {
    const candidates = findCandidates(spec);
    const legacy = candidates.find(c => c.path.toLowerCase() === spec.legacy.toLowerCase()) || null;
    const chosen = legacy || candidates[0] || null;
    const base = baseline && baseline.files && baseline.files[spec.key] || null;
    const cmp = chosen ? compare(chosen, base) : { baseline: base ? base.path : 'none' };
    const moved = !legacy && !!chosen;
    const drift = !!base && (cmp.size_match === false || cmp.mtime_match === false || cmp.hash_match === false);
    const pythonBin = entries.venv_python && entries.venv_python.chosen
      ? entries.venv_python.chosen.path : null;
    const code = (moved || drift || !base) ? checkCode(spec, chosen, pythonBin) : null;
    entries[spec.key] = {
      legacy: spec.legacy,
      status: !chosen ? 'missing' : (legacy ? 'ok_at_legacy' : 'moved'),
      chosen,
      candidates: candidates.slice(0, 6).map(c => ({ path: c.path, size: c.size, mtime: c.mtime })),
      compare: cmp,
      code,
    };
  }

  const healthy = EXPECTED.every(s => entries[s.key].status === 'ok_at_legacy' || !!entries[s.key].chosen);
  const report = {
    at: new Date().toISOString(),
    trigger: 'error',
    host: 'windows',
    summary: {
      healthy,
      found: EXPECTED.filter(s => !!entries[s.key].chosen).length,
      expected: EXPECTED.length,
      moved: EXPECTED.filter(s => entries[s.key].status === 'moved').length,
      missing: EXPECTED.filter(s => entries[s.key].status === 'missing').length,
      drifted: EXPECTED.filter(s => entries[s.key].compare && entries[s.key].compare.hash_match === false).length,
      bad_code: EXPECTED.filter(s => entries[s.key].code && entries[s.key].code.usable === false).length,
    },
    files: entries,
  };

  try { fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2)); } catch (e) {}

  // First run: freeze what we found as the baseline for future comparisons.
  if (!baseline) {
    const fresh = { created: new Date().toISOString(), files: {} };
    for (const spec of EXPECTED) {
      const e = entries[spec.key];
      if (e.chosen) fresh.files[spec.key] = e.chosen;
    }
    try { fs.writeFileSync(BASELINE_FILE, JSON.stringify(fresh, null, 2)); } catch (e) {}
    report.summary.baseline_created = true;
  }
  return report;
}

// Resolve live paths for the toolkit. Called once when server.cjs loads.
let _resolved = null;
let _resolvedAt = 0;
function resolvePaths(force) {
  if (_resolved && !force && Date.now() - _resolvedAt < 300000) return _resolved;
  const out = {};
  for (const spec of EXPECTED) {
    const candidates = findCandidates(spec);
    const legacy = candidates.find(c => c.path.toLowerCase() === spec.legacy.toLowerCase());
    out[spec.key] = (legacy || candidates[0] || {}).path || spec.legacy;
  }
  _resolved = out;
  _resolvedAt = Date.now();
  return out;
}

module.exports = { diagnose, resolvePaths, EXPECTED, BASELINE_FILE, REPORT_FILE };

if (require.main === module) {
  console.log(JSON.stringify(diagnose(), null, 2));
}
