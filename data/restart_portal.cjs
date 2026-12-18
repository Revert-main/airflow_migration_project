'use strict';

/* Restarts the dev portal and waits for it to answer, so the browser tests do not race a
   cold start. Uses turbo so the wait is a third of the wall clock without skipping the
   health check.
   Run: node data/restart_portal.cjs [--wait sec] */

const { execSync, spawn } = require('child_process');
const path = require('path');
const turbo = require('./turbo.cjs');

const PROJECT = path.join(__dirname, '..');
const SERVER = path.join(PROJECT, 'chocolate_server', 'server.cjs');
const PORT = 80;

const waitAt = process.argv.indexOf('--wait');
const WAIT = waitAt >= 0 ? Number(process.argv[waitAt + 1]) : 60 * 1000;

async function isUp() {
    try {
        const r = await fetch('http://127.0.0.1/api/wt/health', { signal: AbortSignal.timeout(4000) });
        const j = await r.json();
        return j && j.ok ? j : false;
    } catch (e) { return false; }
}

(async () => {
    /* stop whatever holds the port */
    try {
        const out = execSync(
            'powershell -NoProfile -Command "' +
            'Get-NetTCPConnection -LocalPort ' + PORT + ' -State Listen -ErrorAction SilentlyContinue | ' +
            'Select-Object -ExpandProperty OwningProcess -Unique | ' +
            'ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }"',
            { encoding: 'utf8', timeout: 30000 }
        );
        if (out.trim()) console.log('  stopped a listener on :' + PORT);
    } catch (e) {
        console.log('  (nothing was listening, or could not tell)');
    }

    await turbo.sleep(1500);

    const child = spawn(process.execPath, ['server.cjs'], {
        cwd: path.dirname(SERVER),
        detached: true,
        stdio: 'ignore'
    });
    child.unref();
    console.log('  started the portal (pid ' + child.pid + ')');

    const r = await turbo.poll(isUp, {
        every: 800,
        until: WAIT,
        floor: 300,
        label: 'portal health'
    });

    if (r.ok) {
        const j = r.value;
        console.log('  up in ' + r.waitedReal + ' ms real / ' + r.waitedVirtual + ' ms as the work sees it');
        console.log('  index: ' + j.index.documents + ' chunks, ' + (j.index.bySource || []).length + ' layers');
        console.log('  memory: ' + (j.memory ? j.memory.turns + ' turns' : 'missing'));
        console.log('  turbo: ' + JSON.stringify(turbo.report()));
    } else {
        console.log('  DID NOT COME UP after ' + r.waitedReal + ' ms (' + r.tries + ' tries)');
        process.exit(1);
    }
})();

// time: real 2026-12-16T04:04:06.094Z  |  warped 2026-12-16T04:04:30.619Z (+00:00:16.309)  |  5.0x  |  saved 16.309s  |  real 00:00:08.154  |  modelled 00:00:24.463  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
