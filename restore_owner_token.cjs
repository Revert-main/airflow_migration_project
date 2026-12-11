/* Restore the owner-bound web token record that /api/user/web-token/upload wiped.
   Root cause (measured 2026-12-11): the upload route does saveTokens([rec]) -
   it replaces the WHOLE file with one {name:'main', owner:null} record, so the
   owner record owner-whatisthis-20261122 (owner=whatisthis@sara.com) was dropped
   when the endpoint was called 11x between 04:56-04:59Z. loadTokens() reads the
   file fresh on every request, so writing the file is enough - no restart.
   Prints metadata only, never token values. */
const fs = require('fs');

const TOKENS = 'E:\\sara_memory\\web_tokens.json';
const BAK = 'E:\\sara_memory\\web_tokens.json.bak-upload-2026-12-11T04-56-32-596Z'; // last state with both records (content mtime Nov 22)
const OWNER = 'whatisthis@sara.com';

const cur = JSON.parse(fs.readFileSync(TOKENS, 'utf8'));
const bak = JSON.parse(fs.readFileSync(BAK, 'utf8'));

const ownerRec = bak.find(r => r && r.owner === OWNER && r.active);
if (!ownerRec) { console.log('FATAL: owner record not found in backup'); process.exit(1); }
if (!Array.isArray(cur)) { console.log('FATAL: current file is not an array'); process.exit(1); }

const already = cur.find(r => r && r.owner === OWNER);
if (already) { console.log('ALREADY PRESENT: owner record exists, nothing to do'); process.exit(0); }

// The live 'main' record stays exactly as-is (it is mirrored into exec_token.txt).
const mainRec = cur.find(r => r && r.name === 'main');
if (mainRec && bak.find(r => r && r.name === 'main' && r.token === mainRec.token)) {
    console.log('main token unchanged since backup (same value)');
} else {
    console.log('NOTE: current main differs from backup main (current kept)');
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backup = TOKENS + '.bak-prerestore-' + stamp;
fs.copyFileSync(TOKENS, backup);

const merged = [mainRec || cur[0], ownerRec].filter(Boolean);
fs.writeFileSync(TOKENS, JSON.stringify(merged, null, 2), 'utf8');

// re-parse to prove the written file is valid
const check = JSON.parse(fs.readFileSync(TOKENS, 'utf8'));
console.log('backup: ' + backup.split('\\').pop());
console.log('written records: ' + check.length);
check.forEach(r => console.log('  name=' + r.name + ' owner=' + (r.owner || 'null') +
    ' active=' + r.active + ' root=' + !!r.root + ' toklen=' + String(r.token).length));
console.log('RESTORE OK');
