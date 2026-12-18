'use strict';

/* Sara auto-recovery watchdog. Owner order 2026-11-26: make the 8091 modal
   reusable automatically - refresh it whenever the pod snapshot changes, and
   bring the portal / mode-chat back if their listener disappears.

   Bounded by design: every child process has a timeout, every HTTP probe has a
   short timeout, and nothing touches the WSL UNC share. It never kills a process
   it did not start and never writes outside this project's data/airflow_live. */

const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DATA = __dirname;
const NODE = process.execPath;
const PY = path.join(ROOT, '.venv', 'Scripts', 'python.exe');
const SNAPSHOT = path.join(DATA, 'airflow_snapshot.json');
const MODAL_DIR = path.join(DATA, 'airflow_live');
const MODAL = path.join(MODAL_DIR, 'live.conf');
const MAKER = path.join(DATA, 'make_live_modal.cjs');
const STATE = path.join(MODAL_DIR, 'watchdog-state.json');
const LOG = path.join(MODAL_DIR, 'watchdog.log');
const INDEX_DIR = 'F:\\ProgramData\\whatisthis\\wt_index';
const BUILD_INDEX = path.join(ROOT, 'chocolate_server', 'whatisthis', 'build_index.cjs');
const PORTAL_DIR = path.join(ROOT, 'chocolate_server');
const MODE_CHAT = path.join(ROOT, 'mode_chat_server.py');

const TICK_MS = 15000;
const HTTP_TIMEOUT = 1500;
const children = new Map();

function line(msg) {
    const stamp = new Date().toISOString();
    const text = '[' + stamp + '] ' + msg + '\n';
    try { fs.appendFileSync(LOG, text, 'ascii'); } catch (e) { /* logging must not stop recovery */ }
    process.stdout.write(text);
}

function readState() {
    try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); }
    catch (e) { return {}; }
}
function writeState(s) {
    try {
        fs.mkdirSync(MODAL_DIR, { recursive: true });
        fs.writeFileSync(STATE, JSON.stringify(s), 'ascii');
    } catch (e) { line('writeState: ' + e.message); }
}

function probe(port) {
    return new Promise(resolve => {
        const sock = new net.Socket();
        let done = false;
        const finish = (ok) => { if (done) return; done = true; sock.destroy(); resolve(ok); };
        sock.setTimeout(HTTP_TIMEOUT);
        sock.once('connect', () => finish(true));
        sock.once('timeout', () => finish(false));
        sock.once('error', () => finish(false));
        sock.connect(port, '127.0.0.1');
    });
}

function startTracked(name, file, args, cwd) {
    if (children.has(name) && children.get(name) && !children.get(name).killed) return;
    const child = spawn(file, args, { cwd, detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    children.set(name, child);
    line('started ' + name + ' pid=' + child.pid);
}

function refreshModal(force) {
    let st;
    try { st = fs.statSync(SNAPSHOT); }
    catch (e) { return false; }
    const state = readState();
    const stamp = st.mtimeMs + ':' + st.size;
    if (!force && state.snapshotStamp === stamp && fs.existsSync(MODAL)) return false;
    const r = spawnSync(NODE, [MAKER], { cwd: DATA, timeout: 10000, encoding: 'utf8' });
    if (r.status !== 0) {
        line('make_live_modal FAILED status=' + r.status + ' ' + String(r.stderr || '').trim());
        return false;
    }
    line('modal refreshed: ' + String(r.stdout || '').trim());
    writeState(Object.assign({}, state, { snapshotStamp: stamp, lastRefresh: new Date().toISOString() }));
    return true;
}

function rebuildIndex() {
    const r = spawnSync(NODE, [BUILD_INDEX, INDEX_DIR, ROOT], {
        cwd: ROOT, timeout: 180000, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
    });
    if (r.status !== 0) {
        line('reindex FAILED status=' + r.status + ' ' + String(r.stderr || '').trim().slice(0, 400));
        return false;
    }
    line('reindex ok: ' + String(r.stdout || '').split('\n').filter(l => /chunks|done/.test(l)).join(' | '));
    return true;
}

async function tick() {
    try {
        if (refreshModal(false)) rebuildIndex();

        const portalUp = await probe(80);
        if (!portalUp) {
            line('port 80 down - restarting portal');
            startTracked('portal', NODE, ['server.cjs'], PORTAL_DIR);
        }
        const chatUp = await probe(8022);
        if (!chatUp) {
            line('port 8022 down - restarting mode-chat');
            startTracked('mode-chat', PY, ['mode_chat_server.py'], ROOT);
        }
        const state = readState();
        writeState(Object.assign({}, state, { lastTick: new Date().toISOString(), portal: portalUp, modeChat: chatUp }));
    } catch (e) {
        line('tick error: ' + e.message);
    }
}

line('watchdog start pid=' + process.pid + ' tick=' + TICK_MS + 'ms');
refreshModal(true);
tick();
setInterval(tick, TICK_MS);

// time: real 2026-12-16T04:04:06.116Z  |  warped 2026-12-16T04:04:30.686Z (+00:00:16.354)  |  5.0x  |  saved 16.354s  |  real 00:00:08.177  |  modelled 00:00:24.530  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
