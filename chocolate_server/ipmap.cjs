'use strict';

/* Standard IP table -- /ipmap (page) and /api/ipmap (JSON), added 2026-12-11.
 *
 * Why this file exists: IP addresses were scattered across portal pages,
 * knowledge notes and scripts, some pointing at hosts that no longer exist
 * (192.168.1.10 was this PC's old address, 192.168.1.37 was once labelled
 * "the Windows host"). This module is the single source of truth: the table
 * below is the standard, `ping` decides alive/down at request time, and the
 * drive scan (data/ip_scan.cjs -> data/ip_inventory*.json) supplies which
 * files still mention each address.
 *
 * Standard vs retired:
 *   - STANDARD  addresses to USE. 192.168.108.130 (Mint D VM) is raised to
 *     standard by the owner's decision of 2026-12-11.
 *   - RETIRED   measured down on 2026-12-11. Listed so an old link can be
 *     recognised and replaced, not repeated.
 *
 * 05-machine.md still records 192.168.1.10 as this PC's address (the file is
 * installer-owned and must not be edited by hand); live measurement says the
 * Wi-Fi adapter is manual 192.168.1.23 now. The table reports what is true
 * on the wire and the retired row explains the conflict. */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');

/* Addresses every page/document should use. */
const STANDARD = [
    { ip: '192.168.108.130', role: 'standard', th: 'Mint D VM (VMware) — ค่ามาตรฐานของ Mint ทุกหน้าให้ใช้ตัวนี้',
        en: 'Mint D VM (VMware) — the standard Mint address; use this everywhere' },
    { ip: '192.168.1.23', role: 'host', th: 'เครื่องนี้ (Wi-Fi, manual) — portal :80 · /hub · whatisthis :8788',
        en: 'This PC (Wi-Fi, manual) — portal :80 · /hub · whatisthis :8788' },
    { ip: '10.212.166.212', role: 'host', th: 'เครื่องนี้ — ที่อยู่ที่สองบน Wi-Fi (default route ผ่าน 10.212.166.21)',
        en: 'This PC — second address on Wi-Fi (default route via 10.212.166.21)' },
    { ip: '192.168.108.128', role: 'guest', th: 'Mint VM เครื่องแรก (VMware) — ยังตอบ ping',
        en: 'First Mint VM (VMware) — still answers ping' },
    { ip: '192.168.108.1', role: 'host', th: 'VMware VMnet8 (NAT) — ที่อยู่ฝั่งโฮสต์',
        en: 'VMware VMnet8 (NAT) — host-side address' },
    { ip: '192.168.82.1', role: 'host', th: 'VMware VMnet1 (host-only)',
        en: 'VMware VMnet1 (host-only)' }
];

/* Measured down 2026-12-11 (ping,1s timeout). Keep the reason short: the row
   exists so someone who finds the address in an old file knows to replace it. */
const RETIRED = [
    { ip: '192.168.1.10', th: 'ที่อยู่เก่าของเครื่องนี้ (เขียนไว้ใน 05-machine.md) — ตอนนี้ดับแล้ว ใช้ 192.168.1.23',
        en: "This PC's old address (still recorded in 05-machine.md) — down now; use 192.168.1.23" },
    { ip: '192.168.1.37', th: 'เคยถูกเรียกว่า "the Windows host" ใน pagefix-wtpanel.js — ดับแล้ว',
        en: 'Once labelled "the Windows host" in pagefix-wtpanel.js — down' },
    { ip: '192.168.1.30', th: 'อุปเก่าบน LAN — ดับแล้ว', en: 'Old LAN device — down' },
    { ip: '192.168.1.71', th: 'อุปเก่าบน LAN — ดับแล้ว', en: 'Old LAN device — down' },
    { ip: '192.168.1.28', th: 'อุปเก่าบน LAN — ดับแล้ว', en: 'Old LAN device — down' },
    { ip: '192.168.1.1', th: 'เราเตอร์เดิมของสาย 192.168.1.x — ไม่ตอบแล้ว (เส้นทางหลักตอนนี้ผ่าน 10.212.166.21)',
        en: 'Former router of the 192.168.1.x net — no answer (default route now goes via 10.212.166.21)' },
    { ip: '192.168.144.1', th: 'เราเตอร์/อุปเก่า — ดับแล้ว', en: 'Old router/device — down' },
    { ip: '172.18.64.1', th: 'เดสก์ท็อปเครือข่ายเก่า — ดับแล้ว', en: 'Old desktop-network adapter — down' },
    { ip: '100.70.176.124', th: 'ที่อยู่ tailnet เก่า — ไม่ตอบแล้ว', en: 'Old tailnet address — no answer' },
    { ip: '192.168.137.1', th: 'เดสก์ท็อป Windows เก่า (Mobile Hotspot range) — ดับแล้ว', en: 'Old Windows hotspot address — down' },
    { ip: '192.168.137.20', th: 'อุปในช่วง hotspot เก่า — ดับแล้ว', en: 'Old hotspot-range device — down' }
];

const PING_TIMEOUT_MS = 1000;
const CACHE_TTL_MS = 60000;
const pingCache = new Map(); // ip -> { at, alive, ms }

function pingOnce(ip) {
    return new Promise((resolve) => {
        const t0 = Date.now();
        execFile('ping.exe', ['-n', '1', '-w', String(PING_TIMEOUT_MS), ip],
            { timeout: PING_TIMEOUT_MS + 2000, windowsHide: true }, (err, stdout) => {
                const out = String(stdout || '');
                const m = out.match(/time[=<]\s*(\d+)\s*ms/i);
                const alive = !err && /TTL=|time[=<]/i.test(out);
                resolve({ alive, ms: m ? parseInt(m[1], 10) : (alive ? Math.max(1, Date.now() - t0) : null) });
            });
    });
}

async function ping(ip) {
    const hit = pingCache.get(ip);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit;
    const r = await pingOnce(ip);
    const entry = { at: Date.now(), alive: r.alive, ms: r.ms };
    pingCache.set(ip, entry);
    return entry;
}

/* Every data/ip_inventory*.json the scan passes have produced. Counts are
   summed across passes (one pass per drive batch); samples are de-duplicated
   because the same file appears in several passes. Samples are capped at12
   per pass inside ip_scan.cjs, so `refCount` (real total) and `refs`
   (earliest known files) can disagree -- the API says so explicitly. */
function loadInventories() {
    const invs = [];
    const seenAt = new Set();
    let files = [];
    try { files = fs.readdirSync(DATA).filter((f) => /^ip_inventory.*\.json$/.test(f)); }
    catch (e) { return invs; }
    for (const f of files.sort()) {
        try {
            const j = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
            /* ip_inventory.json is copied to ip_inventory_<drives>.json after
               each pass, so the same scan can exist under two names. Counting
               it twice would double every refCount -- dedupe on the scan's own
               timestamp, which differs between passes but not between copies. */
            const key = j.at || f;
            if (seenAt.has(key)) continue;
            seenAt.add(key);
            invs.push({ file: f, at: j.at || null, budgetSec: j.budgetSec || null, byIp: j.byIp || {} });
        } catch (e) { /* a half-written pass must not break the page */ }
    }
    return invs;
}

function refsFor(ip, invs) {
    const seen = new Set();
    const refs = [];
    let refCount = 0;
    for (const inv of invs) {
        const e = inv.byIp[ip];
        if (!e) continue;
        refCount += e.count || 0;
        for (const s of (e.samples || [])) {
            const key = s.file + ':' + s.line;
            if (seen.has(key)) continue;
            seen.add(key);
            refs.push({ file: s.file, line: s.line, from: inv.file });
        }
    }
    refs.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    return { refCount, refs: refs.slice(0, 10) };
}

async function row(def, invs, section) {
    const [p, refs] = await Promise.all([ping(def.ip), Promise.resolve(refsFor(def.ip, invs))]);
    return {
        ip: def.ip,
        role: def.role || section,
        standard: section === 'standard',
        th: def.th,
        en: def.en,
        alive: p.alive,
        ms: p.ms,
        refCount: refs.refCount,
        refs: refs.refs
    };
}

async function report() {
    const invs = loadInventories();
    const [standard, retired] = await Promise.all([
        Promise.all(STANDARD.map((d) => row(d, invs, 'standard'))),
        Promise.all(RETIRED.map((d) => row(d, invs, 'retired')))
    ]);
    return {
        at: new Date().toISOString(),
        measured: 'live ping at request time; retired rows were down when the table was written (2026-12-11)',
        conflict: '05-machine.md records 192.168.1.10 as this PC (installer-owned file, not editable by hand). Live measurement: Wi-Fi is manual 192.168.1.23, .10 does not answer. Use .23.',
        standard,
        retired,
        inventories: invs.map((i) => ({ file: i.file, at: i.at, budgetSec: i.budgetSec })),
        samplesCapped: 'ip_scan.cjs keeps at most 12 sample lines per IP per pass; refCount is the real total.'
    };
}

module.exports = { report, STANDARD, RETIRED };
