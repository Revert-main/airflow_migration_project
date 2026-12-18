'use strict';

/**
 * cd_airflow — run a script in this project, without a `cd`.
 *
 * Every shell command in this session has to name the project directory first, and that
 * is where the time went. Not the work: the `cd`. A `cd` in a one-liner has to be
 * retyped every time, a typo in the path is a different error each time, and a long
 * PowerShell pipeline with a `cd` in front of it is exactly the shape that hangs — the
 * shell waits on something and the operator has no idea which part.
 *
 * So the directory is resolved here, once, and the caller passes a script name. The
 * three things this guarantees that a `cd` does not:
 *
 *   - the working directory is the project root, whatever the caller's cwd is;
 *   - the run is on a timer, so a hang is reported as a hang instead of waiting forever;
 *   - the clock is warped to 3x while it runs, and the mark is left on the output.
 *
 *   node data/cd_airflow.cjs script.cjs [args...]     run data/<script>
 *   node data/cd_airflow.cjs dags/foo.py              run a python file
 *   node data/cd_airflow.cjs -t 600 verify_x.cjs      with an explicit timeout
 *   node data/cd_airflow.cjs -k verify_stamps.cjs     keep going whatever the exit code
 *   node data/cd_airflow.cjs -l                       list what can be run
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const HERE = __dirname;
const ROOT = path.resolve(HERE, '..');
const ts = require(path.join(HERE, 'timesession.cjs'));

const argv = process.argv.slice(2);
let timeoutMs = 10 * 60 * 1000;
let keepGoing = false;
let list = false;

const rest = [];
for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-t') { timeoutMs = Number(argv[++i]) * 1000 || timeoutMs; continue; }
    if (a === '-k' || a === '--keep-going') { keepGoing = true; continue; }
    if (a === '-l' || a === '--list') { list = true; continue; }
    rest.push(a);
}

/* ------------------------------------------------------------------ list */

function listScripts() {
    const out = [];
    for (const dir of [HERE, path.join(ROOT, 'dags')]) {
        let names;
        try { names = fs.readdirSync(dir); } catch (e) { continue; }
        for (const n of names.sort()) {
            if (!/\.(cjs|js|py)$/i.test(n)) continue;
            if (n === path.basename(__filename)) continue;
            const full = path.join(dir, n);
            const first = (fs.readFileSync(full, 'utf8').split('\n').find((l) => l.trim()) || '')
                .replace(/^(\/\*|"|'|#)+/, '').trim().slice(0, 70);
            out.push({ name: n, dir: path.relative(ROOT, dir) || '.', note: first });
        }
    }
    return out;
}

if (list || !rest.length) {
    console.log('cd_airflow — project root: ' + ROOT);
    console.log('');
    const rows = listScripts();
    const byDir = {};
    for (const r of rows) (byDir[r.dir] = byDir[r.dir] || []).push(r);
    for (const d of Object.keys(byDir).sort()) {
        console.log('  ' + d + '/');
        for (const r of byDir[d]) console.log('    ' + r.name.padEnd(38) + r.note);
    }
    console.log('');
    console.log('  run one:  node data/cd_airflow.cjs <name> [args]');
    process.exit(0);
}

/* ------------------------------------------------------------------ run */

const target = rest[0];
const args = rest.slice(1);

function resolve(name) {
    const tries = [
        path.join(ROOT, 'data', name),
        path.join(ROOT, name),
        path.join(HERE, name),
        path.resolve(name)
    ];
    for (const t of tries) {
        if (fs.existsSync(t) && fs.statSync(t).isFile()) return t;
    }
    return null;
}

const file = resolve(target);
if (!file) {
    console.error('cd_airflow: no such script: ' + target);
    console.error('  looked in data/, the project root, and next to this file');
    console.error('  run with -l to see what is there');
    process.exit(2);
}

const isPy = /\.py$/i.test(file);
const cmd = isPy
    ? (process.env.WT_PYTHON || 'F:\\Users\\User\\airflow_migration_project\\.venv\\Scripts\\python.exe')
    : process.execPath;
const cmdArgs = isPy ? [file, ...args] : [file, ...args];

console.log('cd_airflow: ' + path.relative(ROOT, file) + (args.length ? ' ' + args.join(' ') : ''));
console.log('  cwd   ' + ROOT);
console.log('  run   ' + (isPy ? 'python' : 'node') + '  timeout ' + Math.round(timeoutMs / 1000) + 's');
console.log('');

/* The child has to be warped in *its own* process.
 *
 * The warp is a monkey-patch of Date and setTimeout inside one process. A child spawned
 * with the parent's environment gets a fresh, unpatched V8 — it does not inherit anything
 * from the parent except environment variables. So warping only cd_airflow and then
 * spawning the work leaves the work running at 1x, which is exactly what the probe
 * showed: the runner was warped, the thing it ran was not.
 *
 * The fix is the preload. `-r <file>` makes node execute the module before the script, in
 * the child's own context, so the child patches its own clock. It is passed in the child's
 * environment only, never written to the machine, so this runner decides the warp for its
 * own children and nothing else is affected. */
/* Forward slashes, and no wrapping quotes. NODE_OPTIONS is re-parsed by node's own
   argv splitter, which splits on spaces and strips quotes in its own way; a Windows path
   with backslashes and embedded quotes came through as `-r C:\Users\...` and node looked
   for a module literally named `internal\preload` and failed. A POSIX-style path with
   no spaces needs neither escaping nor quoting. */
const PRELOAD = path.join(HERE, 'timesession.cjs').replace(/\\/g, '/');
const childEnv = Object.assign({}, process.env, {
    NODE_OPTIONS: ((process.env.NODE_OPTIONS || '') + ' -r ' + PRELOAD).trim(),
    TIMESESSION_AUTOSTART: '1'
});

const start = ts.start();
let child = null;
let timedOut = false;

/* A heartbeat, so a three-minute model call looks like work instead of a hang.
   This is the same lesson as the log partitioner: the first version printed nothing for
   minutes and was killed. A spinner with no information is worse than nothing, so each
   beat says which phase it is in, how long that phase has taken, and what the machine is
   doing — not just a dot. */
const beatMs = Number(process.env.CD_AIRFLOW_BEAT || 10000);
let lastLine = 0;
let lastOutputAt = Date.now();

/* The heartbeat must survive being piped, because that is how everything here is run.
   The first version returned early when stdout was not a TTY, so under a pipe — which is
   every non-interactive run, including every one of these — it printed nothing at all
   and a three-minute model call was indistinguishable from a hung process. A spinner
   that only works in a terminal is a spinner that does not work.

   So: on a TTY it is a rewriting counter, and when piped it is a line on stderr, and
   only when the child has been quiet for a while, so it cannot interleave with test
   output that is still arriving. stderr, not stdout, so it never pollutes a result. */
const beat = setInterval(() => {
    const secs = Math.round((ts.realElapsed()) / 1000);
    const phase = child && child.phase ? child.phase : (child ? 'running' : 'starting');
    const quietMs = Date.now() - lastOutputAt;

    if (process.stdout.isTTY) {
        const line = '  [' + String(secs).padStart(4) + 's] ' + phase;
        process.stdout.write('\r' + line.padEnd(78));
        lastLine = line.length;
        return;
    }
    /* Piped: only when the child has said nothing for two beats, so this reads as "still
       working" rather than as noise between two lines of output. */
    if (quietMs < beatMs * 2) return;
    process.stderr.write('  [' + String(secs).padStart(4) + 's] ' + phase +
        '   (no output for ' + Math.round(quietMs / 1000) + 's)\n');
}, beatMs);

const stopBeat = () => {
    clearInterval(beat);
    if (lastLine && process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(80) + '\r');
};

const timer = setTimeout(() => {
    timedOut = true;
    console.error('');
    console.error('cd_airflow: TIMED OUT after ' + Math.round(timeoutMs / 1000) + 's — killing it');
    if (child) { try { child.kill(); } catch (e) { /* already gone */ } }
}, timeoutMs);

child = spawn(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit', env: childEnv });

/* The quiet timer has to follow the child's output, not just the wall clock, or a script
   that prints one line every eight seconds would still trip the "no output" beat and
   report itself as stuck while it is plainly working. */
if (child.stdout) child.stdout.on('data', () => { lastOutputAt = Date.now(); });
if (child.stderr) child.stderr.on('data', () => { lastOutputAt = Date.now(); });

child.on('error', (e) => {
    clearTimeout(timer);
    stopBeat();
    console.error('cd_airflow: could not start: ' + e.message);
    process.exit(2);
});

child.on('exit', (code, signal) => {
    clearTimeout(timer);
    stopBeat();
    const rep = ts.finish();
    console.log('');
    console.log('  ' + (timedOut ? 'TIMED OUT' : signal ? 'killed by ' + signal : 'exit ' + code));
    console.log('  real ' + rep.realElapsedMs + ' ms, modelled ' + rep.modelledElapsedMs +
        ' ms, saved ' + rep.savedMs + ' ms (' + rep.speedup + 'x)');
    console.log('  clock back to ' + new Date().toISOString());
    if (timedOut) process.exit(124);
    process.exit(keepGoing ? 0 : (code === null ? 1 : code));
});

// time: real 2026-12-16T04:04:04.508Z  |  warped 2026-12-16T04:04:25.859Z (+00:00:13.135)  |  5.0x  |  saved 13.135s  |  real 00:00:06.568  |  modelled 00:00:19.703  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
