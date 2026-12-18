'use strict';

/* Does stamping change the file it stamps?
 *
 * next-steps.md item 2 says an image written as 5,955,584 bytes reads back as 5,955,841
 * twelve seconds later, every time, for .img/.bin/.iso alike, and that a
 * `[timesession] N file(s) stamped` line appears at the same moment. That correlation has
 * never been tested. This does, with no warp and no Airflow in the picture, so the answer
 * is about the stamper rather than about whatever else might be running.
 *
 *   node data\warp_stamp_probe.cjs
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const sleep = (ms) => { const t = Date.now(); while (Date.now() - t < ms); };
let pass = 0, fail = 0;
const ok = (name, good, extra) => {
  if (good) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); }
};

const dir = path.join(os.tmpdir(), 'warp_stamp_probe_' + process.pid);
fs.mkdirSync(dir, { recursive: true });

/* Sizes are read by a NEW process. Reading in the same process would hide the fault: a
 * value cached by the writer's own read would return what it wrote. */
function sizeInNewProcess (f) {
  const out = execFileSync(process.execPath, ['-e',
    'const fs=require("fs");process.stdout.write(String(fs.statSync(process.argv[1]).size))', f],
  { encoding: 'utf8' });
  return Number(out);
}

function bytes (n) { return Buffer.alloc(n, 0x5a); }

(async () => {
  console.log('\ndir: ' + dir);

  console.log('\n1. an .iso written and stamped, read back 12s later');
  {
    const f = path.join(dir, 'probe.iso');
    /* 2 MiB: big enough that a missing-2048-block shows up, small enough to write twice. */
    const want = 2 * 1024 * 1024;
    const buf = bytes(want);
    fs.writeFileSync(f, buf);
    const atWrite = fs.statSync(f).size;
    ok('size on write matches the buffer', atWrite === want, atWrite + ' vs ' + want);

    /* Stamp it exactly as a session would: the session is told about it, then finish()
     * stamps everything tracked. */
    const ts = require(path.join(__dirname, 'timesession.cjs'));
    ts.track(f);
    const stamped = ts.stamp(f, 'probe');
    ok('stamp reported ok', !!(stamped && stamped.ok), stamped && stamped.error);

    const afterStamp = fs.statSync(f).size;
    console.log('       ' + atWrite + ' -> ' + afterStamp + ' after stamp (drift ' +
      (afterStamp - atWrite) + ' bytes, ' + (afterStamp / 2048).toFixed(4) + ' x 2048)');

    await sleep(12000);
    const later = sizeInNewProcess(f);
    console.log('       12s later, new process: ' + later);
    ok('size is stable 12s after the stamp', later === afterStamp,
      'drifted by ' + (later - afterStamp) + ' bytes from ' + afterStamp);
  }

  console.log('\n2. does the last line really survive, and does the file still parse as bytes?');
  {
    const f = path.join(dir, 'probe.iso');
    const b = fs.readFileSync(f);
    const tail = b.slice(-200).toString('latin1');
    ok('a stamp is present at the end', /time: real \d{4}-\d{2}-\d{2}T/.test(tail),
      JSON.stringify(tail.slice(-80)));
    /* An ISO with a comment appended is no longer a multiple of 2048, so it cannot boot.
     * That is the whole point of asking. */
    const blocks = b.length / 2048;
    ok('the result is still a whole number of 2048-byte blocks', Number.isInteger(blocks),
      b.length + ' bytes = ' + blocks + ' blocks');
  }

  console.log('\n3. control: the same file written and NOT stamped');
  {
    const f = path.join(dir, 'control.iso');
    const want = 2 * 1024 * 1024;
    fs.writeFileSync(f, bytes(want));
    const atWrite = fs.statSync(f).size;
    await sleep(12000);
    const later = sizeInNewProcess(f);
    ok('an unstamped file is also stable', later === atWrite,
      atWrite + ' -> ' + later + ' (drift ' + (later - atWrite) + ')');
  }

  console.log('\n4. the stamper twice: does it grow, or does it replace?');
  {
    const f = path.join(dir, 'twice.cjs');
    fs.writeFileSync(f, "'use strict';\nconst x = 1;\nmodule.exports = x;\n");
    const ts = require(path.join(__dirname, 'timesession.cjs'));
    ts.stamp(f, 'first');
    const once = fs.statSync(f).size;
    ts.stamp(f, 'second');
    const twice = fs.statSync(f).size;
    const marks = (fs.readFileSync(f, 'utf8').match(/^\/\/ time: real /gm) || []).length;
    ok('exactly one mark after two stamps', marks === 1, 'found ' + marks);
    ok('the size is stable across the second stamp', Math.abs(twice - once) < 120,
      once + ' -> ' + twice);
  }

  try {
    for (const n of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, n));
    fs.rmdirSync(dir);
  } catch (e) { /* left behind is fine */ }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('crashed: ' + (e && e.stack)); process.exit(1); });

// time: real 2026-12-16T04:04:06.604Z  |  warped 2026-12-16T04:04:32.149Z (+00:00:17.329)  |  5.0x  |  saved 17.329s  |  real 00:00:08.664  |  modelled 00:00:25.993  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
