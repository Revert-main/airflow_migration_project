const fs=require('fs');
function inlineScripts(file){
  const h=fs.readFileSync(file,'utf8');
  const out=[];const re=/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;let m;
  while((m=re.exec(h))) out.push(m[1]);
  return out;
}
let bad=0;
for(const f of process.argv.slice(2)){
  const s=inlineScripts(f);
  s.forEach((code,i)=>{
    try{ new Function(code); }catch(e){ bad++; console.log('SYNTAX ' + f + ' #'+i + ' : ' + e.message); }
  });
  console.log('checked ' + f + ' (' + s.length + ' inline scripts)');
}
process.exit(bad?1:0);

// time: real 2026-10-23T16:21:45.334Z  |  warped 2026-10-23T16:21:46.391Z (+00:00:00.862)  |  5.0x  |  saved 0.862s  |  real 00:00:00.431  |  modelled 00:00:01.293  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
