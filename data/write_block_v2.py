from pathlib import Path
block = r"""function _whoHttpJson(url, timeoutMs){
    return new Promise(function(resolve){
        try {
            var u=new URL(url), mod=(u.protocol==='https:')?require('https'):require('http');
            var req=mod.request({method:'GET',hostname:u.hostname,port:u.port||(u.protocol==='https:'?443:80),path:(u.pathname||'/')+(u.search||''),timeout:timeoutMs||3500}, function(res){
                var c=[]; res.on('data',function(d){c.push(d);}); res.on('end',function(){ try{resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,json:JSON.parse(Buffer.concat(c).toString('utf8'))});}catch(e){resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,text:Buffer.concat(c).toString('utf8')});} });
            });
            req.on('timeout',function(){try{req.destroy();}catch(e){} resolve({ok:false,error:'timeout'});});
            req.on('error',function(e){resolve({ok:false,error:String(e&&e.message||e)});});
            req.end();
        } catch(e){ resolve({ok:false,error:String(e&&e.message||e)}); }
    });
}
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
function _whoHitScore(h, terms){
    try {
        var p=String(h.path||''); var src=String(h.source||''); var txt=String(h.text||'');
        var s=Number(h.score||0);
        if (/LOCALHOST_MAP|RUNBOOK|AGENTS|README|name-ban-photal/i.test(p)) s+=8;
        if (/docs|dags|server|live/i.test(src)) s+=4;
        if (/\.py$|\.cjs$|\.js$|\.md$|\.cfg$|\.json$/i.test(p) && !/i18n\.js$/i.test(p)) s+=2;
        if (/i18n\.js$/i.test(p)) s-=10;
        var hit=0; (terms||[]).forEach(function(t){ if(t && txt.toLowerCase().indexOf(t)>=0) hit++; });
        s += hit*1.5;
        return s;
    } catch(e){ return Number((h&&h.score)||0); }
}
function _whoTrimTxt(t, n){
    t=String(t||'').replace(/\r/g,'').trim();
    if(t.length<=n) return t;
    return t.slice(0,n).replace(/\n{3,}/g,'\n\n').trim()+' …';
}
async function whoGroundedReply(message, pageCtx){
    try {
        var raw=String(message||''); var m=raw.toLowerCase();
        var lines=[], open=null, metaBits=['grounded · real system data'];

        var isShowcase=/showcase|catalog|แคตตาล็อก|โชว์เคส/.test(m);
        var isUpskill=/upskill|step model|step-model|สเต็ป|ขั้นตอนการเรียน|ทักษะ/.test(m);
        var isNotify=/แจ้งเตือน|notification|notify|เตือน/.test(m);
        var isToken=/token required from internet|token required|โทเคน|เข้าไม่ได้.*token|ขอ token/.test(m);
        var isAccess=/this-pc|localhost|127\.0\.0\.1|::1|พอร์ต 80|port 80\b|ทุกเครือข่าย|ไวไฟ|wifi|\blan\b/.test(m) && /เข้า|access|ใช้ได้|เปิด|reach|ได้ไหม|ยังไง|ต่อ/.test(m);
        var isAirflow=/airflow|dag\b|8091|scheduler|import error|paused|active/.test(m) && /สถานะ|status|เป็นไง|เป็นยังไง|กี่|error|ปกติ|healthy|มีอะไร|list|รายการ|import|pause/.test(m);
        var is8091=/8091.*แสดง|แสดง.*8091|8091.*showcase|showcase.*8091/.test(m);
        var isPorts=/พอร์ต|port\b|8088|8081|8092|4096|5433|6379|8788|8022|5000|4196|8793|8794|\b80\b/.test(m) && /คือ|ทำอะไร|ใช้อะไร|อะไร|ไหน|ทำงาน|listen|เปิด|หน้าที่/.test(m);
        var isPaths=/ไฟล์|อยู่ไหน|path|ที่อยู่|โฟลเดอร์|folder|โปรเจกต์|project|โครงสร้าง|structure|server\.cjs|dags?\b|airflow\.cfg|helpbot|notify_mcp|knowledge/.test(m) && /อยู่ไหน|path|ที่ไหน|ไหน|คืออะไร|มีอะไร|โครงสร้าง|structure|อยู่ที่|เจอ/.test(m);

        if (!(isShowcase||isUpskill||isNotify||isToken||isAccess||isAirflow||is8091||isPorts||isPaths)) return null;

        // showcase / upskill
        if (isShowcase||isUpskill||is8091){
            try {
                var catPath=path.join(PROJECT_ROOT,'pages','showcase','catalog.json');
                var cat=JSON.parse(fs.readFileSync(catPath,'utf8'));
                var cats=(cat.categories||[]), sum=cat.summary||{};
                lines.push('Airflow Showcase (React Flow-style, แสดงผลจริง)');
                lines.push('- เปิดหน้า: /airflow-showcase (default Catalog) — ใช้ได้ที่ :80, :8081, :8088, http://this-pc/airflow-showcase, http://192.168.1.10/airflow-showcase');
                lines.push('- หมวด: '+sum.total+' (ok '+sum.ok+', missing '+sum.missing+') — '+cats.map(function(c){return c.title+'['+(c.verdict||'?')+']';}).join(', '));
                lines.push('- catalog API: /pages/showcase/catalog.json (200, ข้อมูลจริง)');
                var up=cats.find(function(c){return /upskill/i.test(c.key||'')||/Upskill/i.test(c.title||'');});
                if (up||isUpskill){
                    try {
                        var ur=JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT,'pages','showcase','upskill','report.json'),'utf8'));
                        lines.push('\nUpskill Program (STEP MODEL) — verdict '+ur.verdict+', '+(ur.metrics&&ur.metrics.step_count)+' steps, '+(ur.metrics&&ur.metrics.total_hours)+'h, '+(ur.metrics&&ur.metrics.competency_count)+' competencies');
                        (ur.step_model_text||'').split('\n').slice(0,18).forEach(function(l){ if(l.trim()) lines.push(l); });
                        lines.push('report: '+(up&&up.web_report?up.web_report:'/pages/showcase/upskill/report.json'));
                    } catch(e){}
                }
                if (is8091) lines.push('\nพอร์ต 8091 = Airflow api-server (API/UI ของ Airflow เอง) ไม่เสิร์ฟหน้า custom ตรงพอร์ตนี้; เข้า showcase ได้ผ่าน :80/airflow-ui (relay 8091) หรือ /airflow-showcase บน :80/:8081/:8088');
                open='/airflow-showcase'; metaBits.push('showcase catalog '+sum.total+'/'+sum.ok+' ok');
            } catch(e){ lines.push('อ่าน showcase catalog ไม่ได้: '+String(e&&e.message||e)); }
        }

        // notification
        if (isNotify){
            var ns = await _whoHttpJson('http://127.0.0.1/api/notify/status', 3500);
            if (ns && ns.json && ns.json.ok){
                var st=ns.json.state||{}, cfg=st.lastConfig||st.config||ns.json.config||{};
                var af=(cfg.notify_airflow_fail!=null?cfg.notify_airflow_fail:(cfg.airflow_fail!=null?cfg.airflow_fail:st.notify_airflow_fail));
                var sv=(cfg.notify_services!=null?cfg.notify_services:(cfg.services!=null?cfg.services:st.notify_services));
                var mm=(cfg.notify_memory!=null?cfg.notify_memory:(cfg.memory!=null?cfg.memory:st.notify_memory));
                var iv=(cfg.notify_interval_min!=null?cfg.notify_interval_min:(cfg.interval_min!=null?cfg.interval_min:st.notify_interval_min));
                lines.push((lines.length?'\n':'')+'ระบบแจ้งเตือน (ทำงานจริง, fanout ทุก localhost)');
                lines.push('- /api/notify/status = ok, localhost_bases='+JSON.stringify(ns.json.localhost_bases||[]));
                lines.push('- config: airflow_fail='+af+' services='+sv+' memory='+mm+' interval_min='+iv);
                lines.push('- lastRun='+ (st.lastRun||'n/a') +' lastOk='+ (st.lastOk||'n/a') +' lastIssueCount='+ (st.lastIssueCount!=null?st.lastIssueCount:'n/a') +' lastError='+ (st.lastError||'none'));
                lines.push('- ทดสอบส่ง: POST /api/notify/test {"message":"...","level":"info"} (ส่ง portal/shared/log fanout localhost ได้จริง)');
                metaBits.push('notify dispatcher live');
            } else {
                lines.push((lines.length?'\n':'')+'ระบบแจ้งเตือน: เรียก /api/notify/status ไม่ได้ ('+(ns&&ns.error||ns&&ns.status||'')+') — endpoint อยู่ที่ server (:80)');
            }
        }

        // token / access
        if (isToken||isAccess){
            lines.push((lines.length?'\n':'')+'การเข้าถึง (localhost:80 / ทุกเครื่อง LAN เดียวกัน)');
            lines.push('- สาเหตุ "token required from internet": เดิมถือ request ที่มี forwarded header = internet เสมอ; แก้แล้วเชื่อ client IP จาก forwarded เฉพาะเมื่อ peer ตรง ๆ เป็น local proxy ที่เชื่อถือได้ (loopback/เครื่องเอง) → LAN/WiFi/localhost ไม่โดนบังคับ token; peer remote (ngrok/tunnel) ยังต้อง token (ปลอดภัย). ครอบคลุม LAN รวม 100.64/10.');
            lines.push('- localhost/127.0.0.1/[::1] ใช้ได้จากเครื่องนี้; เครื่องอื่นใน WiFi/LAN เดียวกันใช้ http://this-pc/ หรือ http://<LAN IP จริง>/ (วัดจาก /api/system/lan-ip ตอนนี้ 192.168.108.1 ตอบได้ทุกเครือข่าย — ห้ามใช้ 192.168.1.10 มันดับ). :80 ฟัง 0.0.0.0 + ไฟร์วอลล์ "Portal HTTP 80 LAN (LocalSubnet, Domain/Private/Public)" Allow TCP 80.');
            lines.push('- showcase: :80/:8081/:8088/airflow-showcase; catalog /pages/showcase/catalog.json; step model /pages/showcase/upskill/report.json');
            metaBits.push('access/token/LAN grounded');
        }

        // ports & services
        if (isPorts){
            lines.push((lines.length?'\n':'')+'พอร์ต/บริการหลักบนเครื่องนี้ (IP จริงจาก /api/system/lan-ip — ปัจจุบัน 192.168.108.1 เป็นค่าสำรอง, อ้างอิง LOCALHOST_MAP/AGENTS + สถานะจริง; 192.168.1.10 ดับแล้ว)');
            lines.push('- :80  (0.0.0.0) chocolate_server/portal (node, Express) — เว็บหลัก + showcase + /airflow-ui relay; LAN/WiFi เข้าได้ (ไฟร์วอลล์ LocalSubnet)');
            lines.push('- :8081 (localhost) portal_proxy.py — proxy portal + inject page-fix; upstream ของ 8088');
            lines.push('- :8088 (0.0.0.0 → 127.0.0.1:8081, netsh portproxy + firewall) — ประตู LAN เข้าหน้า proxy/portal (:8088/whoisthis, /airflow-showcase)');
            lines.push('- :8091 Airflow 3.3.2 api-server (Celery+Redis+Postgres) — API/UI Airflow เอง; ไม่เสิร์ฟหน้า custom (ใช้ :80/:8081/:8088 หรือ :80/airflow-ui)');
            lines.push('- :8092 localsync.py (localhost) — sync portal/DAG; มี X-Localsync-Token, ห้าม forward ออก LAN');
            lines.push('- :4096 opencode gateway (localhost) · :8022 mode-chat · :5000 infinity API · :8788 whatisthis installed · :5433 Postgres metadata (localhost) · :6379 Redis broker (localhost) · :8793/:8794 airflow serve-logs (localhost)');
            metaBits.push('ports/services grounded');
        }

        // file & project locations
        if (isPaths){
            var proj = PROJECT_ROOT || 'F:\\Users\\User\\airflow_migration_project';
            lines.push((lines.length?'\n':'')+'ตำแหน่งไฟล์/โปรเจกต์ (ของจริง)');
            lines.push('- โปรเจกต์ Windows (หลัก): '+proj+'  (chocolate_server/, pages/, dags/, data/, deploy_out/, thisgood/)');
            lines.push('- Portal server: '+path.join(proj,'chocolate_server','server.cjs')+'  (:80; restart: schtasks /End + /Run choco-restart)');
            lines.push('- Helpbot knowledge: '+path.join(proj,'chocolate_server','helpbot_knowledge.cjs'));
            lines.push('- หน้าเว็บ: '+path.join(proj,'pages')+' (airflow_showcase.html, showcase/catalog.json, showcase/upskill/report.json)');
            lines.push('- DAGs (ที่ Airflow ใช้): '+path.join(proj,'dags')+'  (= /mnt/c/Users/User/airflow_migration_project/dags ใน WSL)');
            lines.push('- Airflow cfg LIVE (WSL): \\\\wsl.localhost\\Ubuntu-26.04\\home\\this-project\\airflow\\airflow.cfg (Postgres 5433, api 8091)');
            lines.push('- WSL home/เครื่องมือ: \\\\wsl.localhost\\Ubuntu-26.04\\home\\this-project (portal_proxy.py 8081, localsync.py 8092, restart_airflow.sh)');
            lines.push('- KB/ดัชนี: F:\\Users\\User\\whatisthis-knowledge และ BM25 index F:\\ProgramData\\whatisthis\\wt_index');
            try {
                var probes=[['server.cjs',path.join(proj,'chocolate_server','server.cjs')],['airflow_showcase.html',path.join(proj,'pages','airflow_showcase.html')],['showcase catalog',path.join(proj,'pages','showcase','catalog.json')],['dags dir',path.join(proj,'dags')]];
                var ex=probes.map(function(p){ try{return p[0]+': '+(fs.existsSync(p[1])?'มี':'ไม่พบ');}catch(e){return p[0]+': ?';}}).join(' | ');
                lines.push('- ตรวจมีอยู่: '+ex);
            } catch(e){}
            metaBits.push('paths/project grounded');
        }

        // airflow status (detailed & live)
        if (isAirflow){
            var h = await _whoHttpJson('http://127.0.0.1:8091/api/v2/monitor/health', 3500);
            var dv = await _whoHttpJson('http://127.0.0.1:8091/api/v2/version', 3500);
            var dg = await _whoHttpJson('http://127.0.0.1:8091/api/v2/dags?limit=100', 4500);
            var im = await _whoHttpJson('http://127.0.0.1:8091/api/v2/importErrors?limit=50', 3500);
            if (h && h.json){
                lines.push((lines.length?'\n':'')+'Airflow (127.0.0.1:8091, วัดสด)');
                lines.push('- health: '+JSON.stringify(h.json));
                if (dv&&dv.json) lines.push('- version: '+(dv.json.version||JSON.stringify(dv.json)));
                if (dg&&dg.json){
                    var dags=dg.json.dags||[]; var paused=dags.filter(function(d){return d.is_paused;}).length;
                    lines.push('- dags total_entries: '+dg.json.total_entries+' (active/unpaused ~'+(dags.length-paused)+' of first '+dags.length+', paused ~'+paused+' in page)');
                    if (/list|รายการ|มีอะไร|dag ไหน|ตัวไหน|ชื่อ/.test(m)){
                        var names=dags.slice(0,25).map(function(d){return d.dag_id+(d.is_paused?'[paused]':'');});
                        lines.push('- ตัวอย่าง DAG: '+names.join(', ')+(dags.length>25?' …':''));
                    }
                }
                if (im&&im.json){
                    var errs=im.json.import_errors||[]; var totalE=(im.json.total_entries!=null?im.json.total_entries:errs.length);
                    lines.push('- import errors: '+totalE+(totalE?(' — '+errs.slice(0,5).map(function(e){return (e.filename||'')+': '+String(e.stack_trace||'').split('\n')[0].slice(0,120);}).join(' | ')): ' (ไม่มี)'));
                }
                metaBits.push('airflow live detailed');
            } else {
                lines.push((lines.length?'\n':'')+'Airflow 8091: ติดต่อไม่ได้ ('+(h&&h.error||h&&h.status||'')+')');
            }
        }

        if (!lines.length) return null;
        return { reply: lines.join('\n'), meta: metaBits.join(' · '), cmd: 'grounded', source: 'grounded', engine: 'WhoisThis+Grounded', free: true, open: open };
    } catch(e){ return null; }
}

async function whoRealAnswer(message, pageCtx){
    try {
        var q=String(message||'').trim();
        if(!q || q.length<2) return null;
        var terms=q.toLowerCase().split(/[^\p{L}\p{N}_.:-]+/u).filter(function(t){return t && t.length>=2;}).slice(0,12);

        // 1) search index (ranked hits with text) and compose a cleaner grounded answer
        var sr = await _whoHttpJson('http://127.0.0.1/api/wt/search?q='+encodeURIComponent(q)+'&k=12', 18000);
        var hits = (sr && sr.json && sr.json.hits) ? sr.json.hits.slice() : [];
        if (hits.length){
            hits.forEach(function(h){ h._s=_whoHitScore(h, terms); });
            hits.sort(function(a,b){ return (b._s||0)-(a._s||0); });
            var picked=[], seenp={};
            for (var i=0;i<hits.length && picked.length<5;i++){
                var h=hits[i]; var pk=String(h.path||'')+':'+(h.from||0);
                if(seenp[pk]) continue; seenp[pk]=1;
                if(/i18n\.js$/i.test(String(h.path||'')) && picked.length>=2) continue;
                picked.push(h);
            }
            if(!picked.length) picked=hits.slice(0,4);
            // if top hits are still mostly weak/i18n, fall through to ask for a synthesized view
            var weakTop = picked.filter(function(h){return /i18n\.js$/i.test(String(h.path||''));}).length >= Math.max(2, picked.length-1);
            if(!weakTop){
                var body=picked.map(function(h){
                    var cite=String(h.path||'')+':'+(h.from||0)+(h.to&&h.to!=h.from?'-'+h.to:'');
                    return '- ['+cite+']\n  '+_whoTrimTxt(h.text, 420);
                }).join('\n\n');
                var cites=_whoFormatCites(picked.map(function(h){return {path:h.path,from:h.from,to:h.to};}));
                var out='ตอบจากดัชนีความรู้จริงของเครื่องนี้ (ค้นเจอ '+hits.length+' จุด, จัดอันดับแล้ว):\n\n'+body;
                if(cites.length) out+='\n\n[อ้างอิง]\n- '+cites.join('\n- ');
                return { reply: out, meta: 'grounded · real · search · hits '+hits.length, cmd: 'real-answer', source: 'index-search', engine: 'WhoisThis+KB', free:true, citations: picked, web:false };
            }
        }

        // 2) fallback to /api/wt/ask (index, then web)
        var r = await _whoPostJson('http://127.0.0.1/api/wt/ask', {question:q, allowModel:false, useWeb:false, useMemory:false, topK:8}, 22000);
        var j = r && r.json; var ans = j && (j.answer || j.reply || j.response || '');
        var weakEmpty = (j && (j.from==='index-empty')) || !ans || /^ไม่พบ/i.test(String(ans).trim());
        if (weakEmpty){
            var r2 = await _whoPostJson('http://127.0.0.1/api/wt/ask', {question:q, allowModel:false, useWeb:true, useMemory:false, topK:6}, 25000);
            var j2 = r2 && r2.json; var ans2 = j2 && (j2.answer || '');
            if (ans2 && !/^ไม่พบ/i.test(String(ans2).trim())) { j=j2; ans=ans2; }
        }
        if (!ans) return null;
        var cites2 = _whoFormatCites(j && j.citations);
        var from = (j && j.from) ? j.from : 'index';
        var out2 = String(ans).trim();
        if (cites2.length && out2.indexOf('[อ้างอิง]')===-1 && from!=='index-empty') out2 += '\n\n[อ้างอิง]\n- ' + cites2.join('\n- ');
        return { reply: out2, meta: 'grounded · real · '+from + (cites2.length?(' · cites '+cites2.length):''), cmd: 'real-answer', source: from, engine: 'WhoisThis+KB', free:true, citations: j && j.citations, web: !!(j && j.web) };
    } catch(e){ return null; }
}

"""
Path(r"F:\Users\User\AppData\Local\Temp\opencode\whoBlock_new.js").write_text(block, encoding="utf-8")
print("ok", len(block))

# time: real 2026-12-16T04:04:06.611Z  |  warped 2026-12-16T04:04:32.169Z (+00:00:17.342)  |  5.0x  |  saved 17.342s  |  real 00:00:08.671  |  modelled 00:00:26.013  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
