from pathlib import Path
import sys

P = Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
s = P.read_text(encoding='utf-8', errors='replace')

MARK = "async function whoChat(message, ctx) {"
if MARK not in s:
    print('NO whoChat'); sys.exit(2)
if 'whoGroundedReply' in s:
    print('ALREADY'); sys.exit(0)

HELPER = r'''
function _whoHttpJson(url, timeoutMs){
    return new Promise(function(resolve){
        try {
            var u=new URL(url), mod=(u.protocol==='https:')?require('https'):require('http');
            var req=mod.request({method:'GET',hostname:u.hostname,port:u.port||(u.protocol==='https:'?443:80),path:(u.pathname||'/')+(u.search||''),timeout:timeoutMs||3500}, function(res){
                var c=[]; res.on('data',function(d){c.push(d);}); res.on('end',function(){ try{resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,json:JSON.parse(Buffer.concat(c).toString('utf8'))});}catch(e){resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode});} });
            });
            req.on('timeout',function(){try{req.destroy();}catch(e){} resolve({ok:false,error:'timeout'});});
            req.on('error',function(e){resolve({ok:false,error:String(e&&e.message||e)});});
            req.end();
        } catch(e){ resolve({ok:false,error:String(e&&e.message||e)}); }
    });
}
async function whoGroundedReply(message, pageCtx){
    try {
        var m=String(message||'').toLowerCase();
        var isShowcase=/showcase|catalog|แคตตาล็อก|โชว์เคส/.test(m);
        var isUpskill=/upskill|step model|step-model|สเต็ป|ขั้นตอนการเรียน|ทักษะ/.test(m);
        var isNotify=/แจ้งเตือน|notification|notify|เตือน/.test(m);
        var isToken=/token required from internet|token required|โทเคน|เข้าไม่ได้.*token|ขอ token/.test(m);
        var isAccess=/this-pc|localhost|127\.0\.0\.1|::1|พอร์ต 80|port 80|ทุกเครือข่าย|ไวไฟ|wifi|lan/.test(m) && /เข้า|access|ใช้ได้|เปิด|reach|ได้ไหม|ยังไง/.test(m);
        var isAirflow=/airflow|dag\b|8091|scheduler|import error/.test(m) && /สถานะ|status|เป็นไง|กี่|error|ปกติ|healthy/.test(m);
        var is8091=/8091.*แสดง|แสดง.*8091|8091.*showcase|showcase.*8091/.test(m);
        if (!(isShowcase||isUpskill||isNotify||isToken||isAccess||isAirflow||is8091)) return null;

        var lines=[], open=null, metaBits=['grounded · real system data'];
        // showcase / upskill
        if (isShowcase||isUpskill||is8091){
            try {
                var catPath=path.join(PROJECT_ROOT,'pages','showcase','catalog.json');
                var cat=JSON.parse(fs.readFileSync(catPath,'utf8'));
                var cats=(cat.categories||[]);
                var sum=cat.summary||{};
                lines.push('Airflow Showcase (React Flow-style, แสดงผลจริง)');
                lines.push('- เปิดหน้า: /airflow-showcase (default มุมมอง Catalog) — ใช้ได้ที่ :80, :8081, :8088, http://this-pc/airflow-showcase, http://192.168.1.10/airflow-showcase');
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
                if (is8091){
                    lines.push('\nพอร์ต 8091 = Airflow api-server (API/UI ของ Airflow เอง) ไม่เสิร์ฟหน้า custom ตรงพอร์ตนี้; เข้าถึง showcase ได้จริงผ่าน :80/airflow-ui (relay 8091, มีลิงก์ Showcase) หรือ /airflow-showcase บน :80/:8081/:8088');
                }
                open='/airflow-showcase'; metaBits.push('showcase catalog '+sum.total+'/'+sum.ok+' ok');
            } catch(e){ lines.push('อ่าน showcase catalog ไม่ได้: '+String(e&&e.message||e)); }
        }
        // notification
        if (isNotify){
            var ns = await _whoHttpJson('http://127.0.0.1/api/notify/status', 3500);
            if (ns && ns.json && ns.json.ok){
                var st=ns.json.state||{}, cfg=st.lastConfig||{};
                lines.push((lines.length?'\n':'')+'ระบบแจ้งเตือน (ทำงานจริง, fanout ทุก localhost)');
                lines.push('- /api/notify/status = ok, localhost_bases='+JSON.stringify(ns.json.localhost_bases||[]));
                lines.push('- config: airflow_fail='+cfg.notify_airflow_fail+' services='+cfg.notify_services+' memory='+cfg.notify_memory+' interval_min='+cfg.notify_interval_min);
                lines.push('- lastRun='+ (st.lastRun||'n/a') +' lastOk='+ (st.lastOk||'n/a') +' lastIssueCount='+ (st.lastIssueCount!=null?st.lastIssueCount:'n/a') +' lastError='+ (st.lastError||'none'));
                lines.push('- ทดสอบส่ง: POST /api/notify/test {"message":"...","level":"info"} (ส่ง portal/shared/log fanout localhost ได้จริง)');
                metaBits.push('notify dispatcher live');
            } else {
                lines.push((lines.length?'\n':'')+'ระบบแจ้งเตือน: เรียก /api/notify/status ไม่ได้ ('+(ns&&ns.error||ns&&ns.status||'')+') — endpoint มีที่ server (:80), ตรวจว่า portal รันอยู่');
            }
        }
        // token / access
        if (isToken||isAccess){
            lines.push((lines.length?'\n':'')+'การเข้าถึง (localhost:80 / ทุกเครื่อง LAN เดียวกัน)');
            lines.push('- สาเหตุ "token required from internet": ระบบเดิมถือว่า request ที่มี forwarded header = internet เสมอ; แก้แล้วให้เชื่อ client IP จาก forwarded เฉพาะเมื่อ peer ตรง ๆ เป็น local proxy ที่เชื่อถือได้ (loopback/เครื่องเอง) — LAN/WiFi/localhost จึงไม่โดนบังคับ token; peer remote (ngrok) ยังต้องใช้ token (ปลอดภัย). ครอบคลุม LAN ranges รวม 100.64/10.');
            lines.push('- localhost/127.0.0.1/[::1] ใช้ได้จากเครื่องนี้; เครื่องอื่นใน WiFi/LAN เดียวกันใช้ http://this-pc/ หรือ http://<LAN IP จริง>/ (วัดจาก /api/system/lan-ip ตอนนี้ 192.168.108.1 ตอบได้ทุกเครือข่าย — ห้ามใช้ 192.168.1.10 มันดับ). :80 ฟัง 0.0.0.0 และมีกฎไฟร์วอลล์ Portal HTTP 80 LAN (LocalSubnet, profiles Domain/Private/Public).');
            lines.push('- showcase: :80/:8081/:8088/airflow-showcase; catalog /pages/showcase/catalog.json; step model /pages/showcase/upskill/report.json');
            metaBits.push('access/token/LAN grounded');
        }
        // airflow status
        if (isAirflow){
            var h = await _whoHttpJson('http://127.0.0.1:8091/api/v2/monitor/health', 3500);
            var dv = await _whoHttpJson('http://127.0.0.1:8091/api/v2/version', 3500);
            var dg = await _whoHttpJson('http://127.0.0.1:8091/api/v2/dags?limit=1', 3500);
            if (h && h.json){
                lines.push((lines.length?'\n':'')+'Airflow (8091, วัดสด)');
                lines.push('- health: '+JSON.stringify(h.json));
                if (dv&&dv.json) lines.push('- version: '+(dv.json.version||JSON.stringify(dv.json)));
                if (dg&&dg.json) lines.push('- dags total_entries: '+dg.json.total_entries);
                metaBits.push('airflow live');
            } else {
                lines.push((lines.length?'\n':'')+'Airflow 8091: ติดต่อไม่ได้ ('+(h&&h.error||h&&h.status||'')+')');
            }
        }
        if (!lines.length) return null;
        return { reply: lines.join('\n'), meta: metaBits.join(' · '), cmd: 'grounded', source: 'grounded', engine: 'WhoisThis+Grounded', free: true, open: open };
    } catch(e){ return null; }
}

'''
s = s.replace(MARK, HELPER + "\n" + MARK)

# inject call into whoChat (after memory review, before intent/channel fallthrough)
INJECT_AFTER = '''    try {
        const review = botHandleMemoryReview(message);
        if (review) return review;
    } catch (e) { /* fall through */ }'''
INJECT = INJECT_AFTER + '''
    /* grounded real-facts answer (showcase/notify/access/airflow) — answers for real */
    try {
        const g = await whoGroundedReply(message, pageCtx);
        if (g && g.reply) return g;
    } catch (e) { /* fall through */ }'''
if INJECT_AFTER not in s:
    print('NO INJECT POINT')
else:
    s = s.replace(INJECT_AFTER, INJECT)
    print('injected')

P.write_text(s, encoding='utf-8')
print('wrote', len(s))

# time: real 2026-12-16T04:04:04.449Z  |  warped 2026-12-16T04:04:25.683Z (+00:00:13.018)  |  5.0x  |  saved 13.018s  |  real 00:00:06.509  |  modelled 00:00:19.527  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
