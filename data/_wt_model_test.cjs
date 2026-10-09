const path=require('path');
const ROOT=path.join(__dirname,'..');
const k=require(path.join(ROOT,'chocolate_server','whatisthis','knowledge.cjs'));
const a=require(path.join(ROOT,'chocolate_server','whatisthis','answer.cjs'));
(async () => {
  const loaded = k.load(path.join(ROOT,'infinity_memory','wt_index'));
  const qs = ['worker_concurrency \u0e15\u0e31\u0e49\u0e07\u0e40\u0e17\u0e48\u0e32\u0e44\u0e2b\u0e23\u0e48 \u0e41\u0e25\u0e30\u0e2d\u0e32\u0e21\u0e35\u0e19\u0e35\u0e49\u0e15\u0e31\u0e27\u0e40\u0e25\u0e2d'];
  for (const q of qs) {
    console.log('Q: ' + q);
    const t0 = Date.now();
    const r = await a.answer({question:q, state:loaded.state, manifest:loaded.manifest, maxTokens:320});
    console.log('from=' + r.from + '  backend=' + (r.backend||'-') + '  ms=' + (r.ms||Math.round((Date.now()-t0)/1000)*1000));
    console.log('---');
    console.log(r.answer);
    console.log('--- citations ---');
    (r.citations||[]).forEach(c => console.log('  ' + c.path + ':' + c.from + '-' + c.to + '  [' + c.source + ']'));
  }
})().catch(e => { console.error('failed ' + (e.stack||e)); process.exit(1); });

// time: real 2026-10-07T10:36:26.189Z  |  warped 2026-10-07T10:36:26.725Z (+00:00:00.448)  |  5.0x  |  saved 0.448s  |  real 00:00:00.224  |  modelled 00:00:00.672  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
