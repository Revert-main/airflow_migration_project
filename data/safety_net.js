/* ===========================================================================
   safety_net.js -- can every file I touched be put back?

   A backup nobody has checked is not a backup. This session left 39 `.bak-*` files
   scattered next to the things they were protecting, and not one of them had been verified.
   The failure this prevents is specific: a file breaks, the restore is attempted, and the
   backup turns out to be a truncated or half-written copy from the same bad edit.

   For every file this session touched:
     find its backups, newest first
     parse each one, the way its own language is parsed -- a Python backup that no longer
       compiles is not a restore point
     compare it against the live file
     say plainly which files have a usable restore and which do not

   Read-only. It never restores; it only reports what a restore would cost.
   Run: node data/safety_net.js
   =========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PY = 'F:\\Users\\User\\airflow_migration_project\\.venv\\Scripts\\python.exe';
const HOME = process.env.USERPROFILE;

/* Every file this session changed, with the parser that decides whether a copy of it is
   valid. A file with no parser listed is only checked for existing. */
const WATCHED = [
    { p: path.join(__dirname, '..', 'chocolate_server', 'truth', 'index.cjs'), kind: 'js' },
    { p: path.join(__dirname, '..', 'chocolate_server', 'server.cjs'), kind: 'js' },
    { p: path.join(__dirname, '..', 'pages', 'botphotal.js'), kind: 'js' },
    { p: path.join(__dirname, '..', 'pages', 'w.html'), kind: null },
    { p: path.join(__dirname, '..', 'pages', 'truth.html'), kind: null },
    { p: path.join(__dirname, '..', 'pages', 'shifts.html'), kind: null },
    { p: path.join(__dirname, '..', 'pages', 'work.html'), kind: null },
    { p: path.join(__dirname, '..', 'data', 'analyse_work.js'), kind: 'js' },
    { p: path.join(__dirname, '..', 'data', 'audit_mcp.js'), kind: 'js' },
    { p: path.join(__dirname, '..', 'data', 'audit_kb.js'), kind: 'js' },
    { p: path.join(__dirname, '..', 'data', 'verify_botphotal_ui.cjs'), kind: 'js' },
    { p: path.join(__dirname, '..', 'data', 'shoot_botphotal.js'), kind: 'js' },
    { p: path.join(HOME, 'kb_mcp.py'), kind: 'py' },
    { p: path.join(HOME, 'win_mcp.py'), kind: 'py' },
    { p: path.join(HOME, 'wincheck.py'), kind: 'py' },
    { p: path.join(HOME, 'ops_mcp.py'), kind: 'py' },
    { p: path.join(HOME, 'airflow_mcp.py'), kind: 'py' },
    { p: path.join(HOME, '.config', 'opencode', 'opencode.json'), kind: 'jsonc' },
    { p: 'E:\\sara_memory\\memory\\scripts\\index.ps1', kind: 'ps1' },
    { p: 'E:\\sara_memory\\memory\\scripts\\verify_no_secrets.ps1', kind: 'ps1' }
];

function backupsOf(file) {
    const dir = path.dirname(file);
    const base = path.basename(file);
    let names = [];
    try { names = fs.readdirSync(dir); } catch (e) { return []; }
    return names
        .filter(n => n.startsWith(base + '.bak') || n.startsWith(base + '.broken'))
        .map(n => {
            const full = path.join(dir, n);
            let m = 0;
            try { m = fs.statSync(full).mtimeMs; } catch (e) { }
            return { full: full, name: n, mtime: m, bytes: (() => { try { return fs.statSync(full).size; } catch (e) { return -1; } })() };
        })
        .sort((a, b) => b.mtime - a.mtime);
}

/* Parse a copy the way its own language is parsed. A backup that does not parse is not a
   restore point, however recent it is. */
function parses(file, kind) {
    try {
        if (kind === 'js' || kind === 'py' || kind === 'ps1') {
            /* Parse under the extension the language expects. Node decides how to read a
               file from its name, and PowerShell's ParseFile does the same, so a backup
               called index.cjs.bak-20261008 is rejected by both for being "not JavaScript".
               The first run of this tool reported 34 valid backups as unparsable for exactly
               that reason. Stage a copy with a real extension, judge that, delete it. */
            const ext = kind === 'js' ? '.js' : (kind === 'py' ? '.py' : '.ps1');
            const stage = path.join(require('os').tmpdir(), 'sn_' + process.pid + '_' + Math.floor(Math.random() * 1e6) + ext);
            fs.copyFileSync(file, stage);
            try {
                if (kind === 'js') { execFileSync(process.execPath, ['--check', stage], { stdio: 'ignore', timeout: 20000 }); return true; }
                if (kind === 'py') { execFileSync(PY, ['-c', 'import py_compile,sys; py_compile.compile(sys.argv[1], doraise=True)', stage], { stdio: 'ignore', timeout: 20000 }); return true; }
                /* -Command swallows the path: everything after it is folded into the
                   command string, so $args[0] arrives empty and ParseFile is handed a path
                   that is not there, which it reports as one error. A helper script run with
                   -File is the only form that actually receives the argument. */
                const helper = path.join(require('os').tmpdir(), 'sn_parse_' + process.pid + '.ps1');
                fs.writeFileSync(helper,
                    'param($p)\n' +
                    'if (-not (Test-Path $p)) { exit 2 }\n' +
                    '$t=$null; $e=$null\n' +
                    '[void][System.Management.Automation.Language.Parser]::ParseFile($p,[ref]$t,[ref]$e)\n' +
                    'if ($e -and $e.Count) { exit 1 }\n', 'utf8');
                try {
                    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', helper, stage],
                        { stdio: 'ignore', timeout: 25000 });
                    return true;
                } finally { try { fs.unlinkSync(helper); } catch (e) { } }
            } finally { try { fs.unlinkSync(stage); } catch (e) { } }
        }
        if (kind === 'jsonc') {
            /* the config carries {env:NAME} placeholders opencode substitutes, so JSON.parse
               cannot read it and that is not a fault in the backup */
            const t = fs.readFileSync(file, 'utf8');
            if (!/"agent"/.test(t) || !/"mcp"/.test(t)) return false;
            return true;
        }
        return true;
    } catch (e) { return false; }
}

/* Compare two copies of the same file by what they do, not by their bytes.

   Size comparison said "differs" for a file that had only gained a comment, which is noise
   in the one place whose whole job is telling you whether a restore is worth doing. So the
   comments come out first and the comparison is on the code that is left.

   Comment syntax is per language. Note that this comment deliberately does not spell out a
   C-style block delimiter: writing one inside a block comment ends the comment, which is
   exactly how the previous attempt at this function failed to parse. */
function stripComments(text, kind) {
    if (kind === 'py' || kind === 'ps1') {
        /* hash to end of line. Good enough for a change detector: it can miss a hash inside
           a quoted string, and that errs toward "identical", which is the safe direction. */
        return text.split('\n')
            .map(l => { const q = l.indexOf('#'); return q >= 0 ? l.slice(0, q) : l; })
            .join('\n');
    }
    if (kind === 'js' || kind === 'jsonc' || kind === 'html' || kind === null) {
        return text
            .replace(/\/\*[\s\S]*?\*\//g, ' ')
            .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
            .replace(/^\s*<!--[\s\S]*?-->/gm, ' ');
    }
    return text;
}

function codeShape(file, kind) {
    try {
        return stripComments(fs.readFileSync(file, 'utf8'), kind)
            .split('\n').map(l => l.trim()).filter(Boolean).join('\n');
    } catch (e) { return '(unreadable)'; }
}

function compare(backupFile, liveFile, kind) {
    if (!fs.existsSync(liveFile)) return 'no live file';
    const a = codeShape(backupFile, kind), b = codeShape(liveFile, kind);
    if (a === b) return 'same code, comments differ';
    /* Report where the two copies stop agreeing, not how many lines differ. Counting
       mismatches positionally would report thousands for a file that merely gained a line
       near the top, because everything after the insertion slides by one and no longer
       lines up. The line counts and the first divergence say what actually happened. */
    const la = a.split('\n'), lb = b.split('\n');
    let i = 0;
    while (i < la.length && i < lb.length && la[i] === lb[i]) i++;
    if (i >= la.length && i >= lb.length) return 'same code, comments differ';
    return 'same code up to line ' + i
        + '; backup has ' + la.length + ' code lines, live has ' + lb.length
        + '  (live ' + (lb.length - la.length >= 0 ? '+' : '') + (lb.length - la.length) + ')';
}
function main() {
    let withGood = 0, without = 0, liveBad = [];
    console.log('file                                     backups  parses   live');
    console.log('-'.repeat(74));
    for (const w of WATCHED) {
        const exists = fs.existsSync(w.p);
        const baks = backupsOf(w.p);
        let good = 0;
        for (const b of baks) if (parses(b.full, w.kind)) good++;
        const liveOk = exists && parses(w.p, w.kind);
        if (!liveOk) liveBad.push(w.p);
        if (good > 0) withGood++; else without++;
        console.log('  ' + (path.basename(w.p).slice(0, 34) + '                    ').slice(0, 34) +
            String(baks.length).padStart(4) + String(good).padStart(9) +
            String(liveOk ? 'ok' : 'BROKEN').padStart(8));
        if (good > 0) {
            const best = baks.find(b => parses(b.full, w.kind));
            console.log('      newest usable restore: ' + best.name + '  ' + best.bytes + ' b');
            console.log('      live file             : ' + compare(best.full, w.p, w.kind));
        } else if (baks.length) {
            console.log('      ' + baks.length + ' backup(s) exist and NONE of them parse');
        }
    }
    console.log('-'.repeat(74));
    console.log('  ' + withGood + ' file(s) have at least one usable restore point');
    console.log('  ' + without + ' file(s) have none');
    if (liveBad.length) {
        console.log('  LIVE FILES THAT DO NOT PARSE:');
        liveBad.forEach(p => console.log('    ' + p));
    }
}
main();

// time: real 2026-12-16T04:04:06.106Z  |  warped 2026-12-16T04:04:30.654Z (+00:00:16.332)  |  5.0x  |  saved 16.332s  |  real 00:00:08.166  |  modelled 00:00:24.498  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
