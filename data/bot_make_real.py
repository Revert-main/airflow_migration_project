from pathlib import Path
import sys, textwrap

P = Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
s = P.read_text(encoding='utf-8', errors='replace')

# 1) add whoRealAnswer helper (after whoGroundedReply's closing, before whoChat def marker won't work since whoGroundedReply is before whoChat)
# find end of whoGroundedReply - it ends with "}\n\n" then "async function whoChat"
if 'whoRealAnswer' in s:
    print('whoRealAnswer exists')
else:
    anchor = "async function whoChat(message, ctx) {"
    if anchor not in s:
        print('no anchor'); sys.exit(2)
    helper = r'''
async function _whoPostJson(url, body, timeoutMs){
    return await new Promise(function(resolve){
        try {
            var u=new URL(url), mod=(u.protocol==='https:')?require('https'):require('http');
            var data=Buffer.from(JSON.stringify(body||{}),'utf8');
            var req=mod.request({method:'POST',hostname:u.hostname,port:u.port||(u.protocol==='https:'?443:80),path:(u.pathname||'/')+(u.search||''),timeout:timeoutMs||20000,
                headers:{'Content-Type':'application/json','Content-Length':data.length,'Accept':'application/json'}}, function(res){
                var c=[]; res.on('data',function(d){c.push(d);}); res.on('end',function(){
                    var txt=Buffer.concat(c).toString('utf8');
                    try{resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,json:JSON.parse(txt)});}catch(e){resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,text:txt});}
                });
            });
            req.on('timeout',function(){try{req.destroy();}catch(e){} resolve({ok:false,error:'timeout'});});
            req.on('error',function(e){resolve({ok:false,error:String(e&&e.message||e)});});
            req.write(data); req.end();
        } catch(e){ resolve({ok:false,error:String(e&&e.message||e)}); }
    });
}
function _whoFormatCites(cites){
    try {
        var seen={}, out=[]; (cites||[]).forEach(function(c){
            var k=(c.path||c.url||'')+':'+(c.from||0);
            if(!k||seen[k]) return; seen[k]=1;
            var label=c.web?(c.path||c.url):(c.path?(c.path+':'+c.from+(c.to&&c.to!=c.from?'-'+c.to:'')):c.url);
            if(label) out.push(label);
        });
        return out.slice(0,8);
    } catch(e){ return []; }
}
async function whoRealAnswer(message, pageCtx){
    try {
        var q=String(message||'').trim();
        if(!q || q.length<2) return null;
        // Prefer grounded index answer (fast, reliable, no model dependency)
        var r = await _whoPostJson('http://127.0.0.1/api/wt/ask', {question:q, allowModel:false, useWeb:false, useMemory:false, topK:8}, 22000);
        var j = r && r.json;
        var ans = j && (j.answer || j.reply || j.response || '');
        var weakEmpty = (j && (j.from==='index-empty')) || !ans || /^ไม่พบ/i.test(String(ans).trim());
        // If index had nothing useful, try once with web (general knowledge) - still bounded
        if (weakEmpty){
            var r2 = await _whoPostJson('http://127.0.0.1/api/wt/ask', {question:q, allowModel:false, useWeb:true, useMemory:false, topK:6}, 25000);
            var j2 = r2 && r2.json; var ans2 = j2 && (j2.answer || '');
            if (ans2 && !/^ไม่พบ/i.test(String(ans2).trim())) { j=j2; ans=ans2; }
        }
        if (!ans) return null;
        var cites = _whoFormatCites(j && j.citations);
        var from = (j && j.from) ? j.from : 'index';
        var meta = 'grounded · real · '+from + (cites.length?(' · cites '+cites.length):'');
        var out = String(ans).trim();
        if (cites.length && out.indexOf('[อ้างอิง]')===-1 && from!=='index-empty'){
            out += '\n\n[อ้างอิง]\n- ' + cites.join('\n- ');
        }
        return { reply: out, meta: meta, cmd: 'real-answer', source: from, engine: 'WhoisThis+KB', free:true, citations: j && j.citations, web: !!(j && j.web) };
    } catch(e){ return null; }
}
'''
    s = s.replace(anchor, helper + "\n" + anchor)
    print('added whoRealAnswer')

# 2) replace whoChat tail: make weak localBrain default fall back to whoRealAnswer
OLD = r'''    /* full local brain — instant conversation, F: memory aware (cloud AI currently down:
       MiMo 403/unsupported-model, Pollinations 500 ENOSPC+deprecated — see whoisthis.cjs) */
    try {
        let history = [];
        try {
            history = botChatLoad('dark').slice(-12).map(h => ({
                role: h.role === 'user' ? 'user' : 'assistant',
                text: h.text
            }));
        } catch (e) { /* no history */ }
        let memory = [];
        try { memory = botMemoryRows(); } catch (e) { /* no memory */ }
        const brain = localBrainReply(message, { history, memory });
        if (brain && brain.reply) {
            return Object.assign({}, brain, {
                source: 'local',
                engine: 'WhoisThis',
                free: true
            });
        }
        return Object.assign({}, local, { source: 'local', engine: 'WhoisThis', free: true });
    } catch (e) {
        return Object.assign({}, local, { source: 'local', engine: 'WhoisThis', free: true });
    }
}'''
NEW = r'''    /* full local brain — instant conversation, F: memory aware (cloud AI currently down:
       MiMo 403/unsupported-model, Pollinations 500 ENOSPC+deprecated — see whoisthis.cjs) */
    try {
        let history = [];
        try {
            history = botChatLoad('dark').slice(-12).map(h => ({
                role: h.role === 'user' ? 'user' : 'assistant',
                text: h.text
            }));
        } catch (e) { /* no history */ }
        let memory = [];
        try { memory = botMemoryRows(); } catch (e) { /* no memory */ }
        const brain = localBrainReply(message, { history, memory });
        if (brain && brain.reply) {
            // weak generic default? replace with real grounded KB answer so the bot answers everything for real
            var isWeakDefault = (brain.meta === 'chat · local-brain' && brain.cmd === 'chat');
            if (!isWeakDefault) {
                return Object.assign({}, brain, { source: 'local', engine: 'WhoisThis', free: true });
            }
            try {
                var real = await whoRealAnswer(message, pageCtx);
                if (real && real.reply) return real;
            } catch (e2) { /* fall through to brain default */ }
            return Object.assign({}, brain, { source: 'local', engine: 'WhoisThis', free: true });
        }
        try {
            var real2 = await whoRealAnswer(message, pageCtx);
            if (real2 && real2.reply) return real2;
        } catch (e3) {}
        return Object.assign({}, local, { source: 'local', engine: 'WhoisThis', free: true });
    } catch (e) {
        try {
            var real3 = await whoRealAnswer(message, pageCtx);
            if (real3 && real3.reply) return real3;
        } catch (e4) {}
        return Object.assign({}, local, { source: 'local', engine: 'WhoisThis', free: true });
    }
}'''
if OLD not in s:
    print('MISS tail replace')
else:
    s = s.replace(OLD, NEW)
    print('patched tail')

P.write_text(s, encoding='utf-8')
print('wrote', len(s))

# time: real 2026-12-16T04:04:04.497Z  |  warped 2026-12-16T04:04:25.828Z (+00:00:13.115)  |  5.0x  |  saved 13.115s  |  real 00:00:06.557  |  modelled 00:00:19.672  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
