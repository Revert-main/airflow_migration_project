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

// time: real 2026-12-16T04:04:06.518Z  |  warped 2026-12-16T04:04:31.890Z (+00:00:17.156)  |  5.0x  |  saved 17.156s  |  real 00:00:08.578  |  modelled 00:00:25.734  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
