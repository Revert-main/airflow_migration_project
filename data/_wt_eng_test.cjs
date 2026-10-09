const path=require('path');
const ROOT=path.join(__dirname,'..');
const k=require(path.join(ROOT,'chocolate_server','whatisthis','knowledge.cjs'));
const a=require(path.join(ROOT,'chocolate_server','whatisthis','answer.cjs'));
const b=require(path.join(ROOT,'chocolate_server','whatisthis','brain.cjs'));
(async () => {
  const dir = path.join(ROOT,'infinity_memory','wt_index');
  const loaded = k.load(dir);
  const state = loaded.state;
  console.log('loaded docs: ' + state.docs);
  console.log('\n--- who are you ---');
  console.log((await a.answer({question:'\u0e04\u0e38\u0e13\u0e04\u0e37\u0e2d\u0e2d\u0e30\u0e44\u0e23', state, manifest: loaded.manifest})).answer);
  console.log('\n--- what do you know ---');
  console.log((await a.answer({question:'\u0e23\u0e39\u0e49\u0e2d\u0e30\u0e44\u0e23\u0e1a\u0e49\u0e32\u0e07', state, manifest: loaded.manifest})).answer);
  console.log('\n--- index-only answer (model disabled) ---');
  const r = await a.answer({question:'worker_concurrency \u0e15\u0e31\u0e49\u0e07\u0e40\u0e17\u0e48\u0e32\u0e44\u0e2b\u0e23\u0e48', state, manifest: loaded.manifest, allowModel:false});
  console.log('from=' + r.from);
  console.log(r.answer.slice(0,800));
  console.log('\n--- brain plan ---');
  const p = await b.plan();
  p.backends.forEach(x => console.log('  ' + x.id + '  ' + x.base + '  model=' + (x.model||(x.models||[])[0]||'')));
  p.notes.forEach(n => console.log('  note: ' + n));
})().catch(e => { console.error('failed ' + (e.stack||e)); process.exit(1); });

// time: real 2026-10-07T10:36:26.189Z  |  warped 2026-10-07T10:36:26.724Z (+00:00:00.446)  |  5.0x  |  saved 0.446s  |  real 00:00:00.224  |  modelled 00:00:00.670  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
