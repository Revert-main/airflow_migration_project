'use strict';
/* thiscode — time.
 *
 * Fixed offsets, deliberately not IANA zone names. Every other timestamp in this project is
 * already written as UTC-5 / UTC-4 / UTC+7 by Get-DualTimestamp in the .ps1 helpers, and a
 * zone that follows daylight saving would quietly disagree with those files for half the
 * year — UTC-4 is EDT in July and AST in January, so the same printed number would mean two
 * different instants depending on when it was written. Fixed offsets cannot do that.
 *
 * No Intl and no tz database: the offset is arithmetic on the epoch, which is the same
 * arithmetic PowerShell's AddHours does, and it cannot fail on a machine with no ICU data.
 *
 * Zones come from config.time.zones, so adding one is a data edit. A zone that cannot be
 * read is reported rather than dropped — a missing zone that silently vanishes looks exactly
 * like a machine that never had one.
 */
const core = require('./core.cjs');

const DEFAULT_ZONES = ['UTC-5', 'UTC-4', 'UTC+7'];

const pad = (n, w) => String(n).padStart(w, '0');

/* Accepts UTC, UTC-4, UTC-5, UTC+7, +0700, -0400, +07:00, +5:30 and a bare -4. Anything
 * else is an error with the accepted spellings in it, because "UTC 7" and "UTC+7" are the
 * same zone and a typo here would otherwise produce a stamp that is quietly one hour out. */
function parseZone(z) {
    const raw = String(z == null ? '' : z).trim();
    if (!raw) return null;
    const m = /^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?:\s*(?::|\s)?(\d{2}))?$/.exec(raw);
    if (!m) {
        const zero = /^(?:UTC|GMT|Z|0)$/i.test(raw);
        if (zero) return { label: 'UTC', offsetMinutes: 0, given: raw };
        throw new Error('cannot read timezone "' + raw + '" — use UTC, UTC-4, UTC-5 or UTC+7');
    }
    const hours = Number(m[2]);
    const mins = Number(m[3] || 0);
    if (hours > 23 || mins > 59) throw new Error('timezone out of range: ' + raw);
    const offsetMinutes = (m[1] === '-' ? -1 : 1) * (hours * 60 + mins);
    const label = 'UTC' + (offsetMinutes === 0 ? '' :
        (offsetMinutes > 0 ? '+' : '-') + Math.floor(Math.abs(offsetMinutes) / 60) +
        (Math.abs(offsetMinutes) % 60 ? ':' + pad(Math.abs(offsetMinutes) % 60, 2) : ''));
    return { label, offsetMinutes, given: raw };
}

/* The configured set, in configured order. Invalid entries come back as errors with the valid
 * ones still usable, because one bad line in config.json should cost one zone and not the
 * whole stamp. */
function zoneList() {
    const cfg = core.config() || {};
    const named = (cfg.time && Array.isArray(cfg.time.zones)) ? cfg.time.zones : DEFAULT_ZONES;
    const zones = [];
    const errors = [];
    const seen = {};
    for (const z of named) {
        try {
            const p = parseZone(z);
            if (!p) continue;
            if (seen[p.label]) continue;
            seen[p.label] = true;
            zones.push(p);
        } catch (e) { errors.push(e.message); }
    }
    return { zones, errors, primary: (cfg.time && cfg.time.primary) || null };
}

/* The wall clock in one zone. Shifting the epoch and reading UTC fields back is the whole
 * trick; reading local fields off a Date would answer with the machine's own zone instead. */
function shifted(ms, offsetMinutes) {
    return new Date(ms + offsetMinutes * 60000).toISOString().replace('T', ' ').slice(0, 19);
}

function label(zone) {
    const p = typeof zone === 'object' && zone ? zone : parseZone(zone);
    if (!p) return 'UTC';
    return p.label;
}

/* Epoch ms plus every configured zone. UTC is always included whatever the list says, and
 * `iso` always travels with it: UTC is the base the other three are arithmetic on, and iso is
 * the only value that can be fed back into new Date() unambiguously. A stamp without either
 * cannot be checked. */
function stamp(ms, zones) {
    const t = Number(ms);
    const at = Number.isFinite(t) ? t : Date.now();
    const list = [{ label: 'UTC', offsetMinutes: 0 }]
        .concat(Array.isArray(zones) && zones.length ? zones : zoneList().zones);
    const out = { epochMs: at, iso: new Date(at).toISOString() };
    for (const z of list) {
        const p = typeof z === 'object' && z && z.label !== undefined ? z : parseZone(z);
        if (p && out[p.label] === undefined) out[p.label] = shifted(at, p.offsetMinutes);
    }
    return out;
}

/* One line, for tool output where a table would be noise. UTC first because it is the one
 * every other line in these logs is derived from. */
function line(ms, zones) {
    const s = stamp(ms, zones);
    const parts = [];
    for (const k of Object.keys(s)) {
        if (k === 'iso' || k === 'epochMs') continue;
        parts.push(k + ' ' + s[k]);
    }
    return parts.join(' | ');
}

function ago(ms, now) {
    const t = Number(ms);
    if (!Number.isFinite(t) || t <= 0) return 'never';
    const d = Math.max(0, (Number(now) || Date.now()) - t);
    if (d < 1000) return d + 'ms ago';
    if (d < 60000) return Math.round(d / 100) / 10 + 's ago';
    if (d < 3600000) return Math.round(d / 60000) + 'm ago';
    if (d < 86400000) return Math.round(d / 3600000) + 'h ago';
    return Math.round(d / 86400000) + 'd ago';
}

/* The machine's own offset, minutes east of UTC, and what Windows calls it. Named because a
 * stamp list that omits the machine's own zone leaves the reader guessing whether the first
 * column is local time or not. */
function localZone(at) {
    const d = new Date(at == null ? Date.now() : Number(at));
    const offsetMinutes = -d.getTimezoneOffset();
    const name = (() => {
        try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
        } catch (e) { return null; }
    })();
    return {
        offsetMinutes,
        label: label(offsetMinutes === 0 ? 'UTC' : (offsetMinutes > 0 ? '+' : '-') +
            Math.floor(Math.abs(offsetMinutes) / 60) + ':' + pad(Math.abs(offsetMinutes) % 60, 2)),
        name,
        wallClock: new Date(d.getTime() + offsetMinutes * 60000).toISOString().replace('T', ' ').slice(0, 19)
    };
}

module.exports = {
    DEFAULT_ZONES, parseZone, zoneList, shifted, stamp, line, ago, localZone, label,
    primary: () => { const z = zoneList(); return z.primary || (z.zones[0] && z.zones[0].label) || 'UTC'; }
};

// time: real 2026-12-16T04:04:04.426Z  |  warped 2026-12-16T04:04:25.614Z (+00:00:12.973)  |  5.0x  |  saved 12.973s  |  real 00:00:06.486  |  modelled 00:00:19.459  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
