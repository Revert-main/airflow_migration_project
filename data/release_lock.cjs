'use strict';

/* A single-writer lock for release.cjs.
 *
 * Two gates were observed running at once on 2026-11-26: one timed out at its
 * warp budget while the other stamped the same tree underneath it. The gate
 * already detects a moving tree, but only after spending minutes testing it.
 * Refusing a second gate up front is cheaper and leaves a readable reason.
 *
 * The lock lives outside the repo, so a release does not dirty the tree it is
 * certifying. A stale lock left by a crashed pid is reclaimed once; a live
 * owner is never killed. WT_RELEASE_LOCK overrides the path for tests.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const LOCK = process.env.WT_RELEASE_LOCK || path.join(
    process.env.PROGRAMDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
    'whatisthis', 'release_gate.lock'
);

function alive(pid) {
    if (!pid) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch (e) {
        // EPERM means the process exists but belongs to another user.
        return e.code === 'EPERM';
    }
}

function acquire() {
    fs.mkdirSync(path.dirname(LOCK), { recursive: true });
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const fd = fs.openSync(LOCK, 'wx');
            fs.writeSync(fd, String(process.pid));
            return {
                ok: true,
                owner: process.pid,
                path: LOCK,
                release() {
                    try { fs.closeSync(fd); } catch (_) { /* already closed */ }
                    try {
                        const current = Number(fs.readFileSync(LOCK, 'utf8').trim());
                        if (current === process.pid) fs.unlinkSync(LOCK);
                    } catch (_) { /* another owner or already removed */ }
                }
            };
        } catch (e) {
            if (e.code !== 'EEXIST') throw e;
            let owner = 0;
            try { owner = Number(fs.readFileSync(LOCK, 'utf8').trim()) || 0; }
            catch (_) { owner = 0; }
            if (alive(owner)) {
                return { ok: false, owner, path: LOCK, release() {} };
            }
            // Nobody owns it: a crashed gate left the file behind.
            try { fs.unlinkSync(LOCK); } catch (_) { /* raced with the owner */ }
        }
    }
    return { ok: false, owner: 0, path: LOCK, release() {} };
}

module.exports = { acquire, alive, LOCK };

// time: real 2026-12-16T04:04:06.087Z  |  warped 2026-12-16T04:04:30.598Z (+00:00:16.295)  |  5.0x  |  saved 16.295s  |  real 00:00:08.147  |  modelled 00:00:24.442  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
