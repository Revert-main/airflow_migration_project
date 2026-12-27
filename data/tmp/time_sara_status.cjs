/* Time each sync piece of GET /api/sara/status, directly against the modules
   the handler uses -- so the fix targets the slow one, not a guess. */
const path = require('path');
const base = 'C:\\Users\\User\\airflow_migration_project\\chocolate_server';
function t(label, fn) {
    const s = Date.now();
    let v;
    try { v = fn(); } catch (e) { v = 'ERR ' + e.message; }
    const out = typeof v === 'number' ? v
        : (Array.isArray(v) ? 'array[' + v.length + ']'
        : (v && typeof v === 'object' ? 'object{' + Object.keys(v).slice(0, 6).join(',') + '}' : String(v)));
    console.log(label.padEnd(22), String(Date.now() - s).padStart(7) + 'ms', out);
}
const kn = require(path.join(base, 'sara_knowledge.cjs'));
t('kn.sourceCount', () => kn.sourceCount());
t('kn.manifest', () => kn.manifest().length);
const cap = require(path.join(base, 'sara_capabilities.cjs'));
t('cap.readAll', () => cap.readAll().length);
t('cap.count', () => cap.count());
const mem = require(path.join(base, 'sara_memory.cjs'));
t('mem.count', () => mem.count());
const id = require(path.join(base, 'sara_duo_identity.cjs'));
t('id.fused', () => id.fused());

// time: real 2026-12-26T13:03:20.443Z  |  warped 2026-12-26T13:03:21.612Z (+00:00:00.990)  |  5.0x  |  saved 0.990s  |  real 00:00:00.495  |  modelled 00:00:01.485  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
