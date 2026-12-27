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

// time: real 2026-12-26T13:03:20.488Z  |  warped 2026-12-26T13:03:21.748Z (+00:00:01.081)  |  5.0x  |  saved 1.081s  |  real 00:00:00.540  |  modelled 00:00:01.621  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
