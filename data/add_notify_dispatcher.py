import io, shutil, sys
from pathlib import Path

P = Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
MARK = "// ---- 404 handler for all other routes (HTML) ----"
BLOCK = r'''
// ---- Notification dispatcher (real): honors notify_* settings, localhost fanout ----
// Restored 2026-11-08: settings toggles existed but no dispatcher acted on them.
// Delivers to ALL localhost variants (127.0.0.1, localhost, ::1) so it works on every
// machine/localhost context. Backs /api/tododata, shared memory log, and web.log.
(function initNotifyDispatcher(){
    try {
        var notifyState = { lastRun: null, lastOk: null, lastError: null, lastAlerts: [], dedupe: {} };
        var LOCALHOST_BASES = ['http://127.0.0.1', 'http://localhost', 'http://[::1]'];
        function _nnow(){ return new Date().toISOString(); }
        function _nhttp(method, url, body, timeoutMs){
            return new Promise(function(resolve){
                try {
                    var u = new URL(url);
                    var mod = (u.protocol === 'https:') ? require('https') : require('http');
                    var data = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
                    var opts = { method: method, hostname: u.hostname, port: u.port || (u.protocol==='https:'?443:80),
                        path: (u.pathname||'/') + (u.search||''), timeout: timeoutMs||4000,
                        headers: data ? {'Content-Type':'application/json','Content-Length': Buffer.byteLength(data)} : {} };
                    var req = mod.request(opts, function(res){
                        var chunks=[]; res.on('data',function(c){chunks.push(c);});
                        res.on('end',function(){ resolve({ok: res.statusCode>=200 && res.statusCode<300, status: res.statusCode, body: Buffer.concat(chunks).toString('utf8').slice(0,2000)}); });
                    });
                    req.on('timeout', function(){ try{req.destroy();}catch(e){} resolve({ok:false,error:'timeout'}); });
                    req.on('error', function(e){ resolve({ok:false,error:String(e&&e.message||e)}); });
                    if (data) req.write(data); req.end();
                } catch(e){ resolve({ok:false,error:String(e&&e.message||e)}); }
            });
        }
        function _nappend(filePath, line){
            try { fs.mkdirSync(path.dirname(filePath), {recursive:true}); fs.appendFileSync(filePath, line, 'utf8'); return true; } catch(e){ return false; }
        }
        function notifyResolveConfig(){
            var cfg = { notify_airflow_fail:true, notify_services:true, notify_memory:true, notify_interval_min:15 };
            try {
                var emails = [];
                try { if (typeof OWNER_EMAILS !== 'undefined' && OWNER_EMAILS && OWNER_EMAILS.forEach) OWNER_EMAILS.forEach(function(e){emails.push(e);}); } catch(e){}
                try { if (typeof SARA_OWNER_EMAILS !== 'undefined' && Array.isArray(SARA_OWNER_EMAILS)) SARA_OWNER_EMAILS.forEach(function(e){emails.push(e);}); } catch(e){}
                if (!emails.length) emails = ['whatisthis@sara.com'];
                var vals = null;
                for (var i=0;i<emails.length;i++){
                    try { if (typeof readSettingsGroup === 'function'){ var v = readSettingsGroup(emails[i], 'notify'); if (v && typeof v==='object' && Object.keys(v).length){ vals = v; break; } } } catch(e){}
                }
                if (vals){
                    if (typeof vals.notify_airflow_fail === 'boolean') cfg.notify_airflow_fail = vals.notify_airflow_fail;
                    if (typeof vals.notify_services === 'boolean') cfg.notify_services = vals.notify_services;
                    if (typeof vals.notify_memory === 'boolean') cfg.notify_memory = vals.notify_memory;
                    if (vals.notify_interval_min != null) cfg.notify_interval_min = Math.max(1, Math.min(1440, parseInt(vals.notify_interval_min,10)||15));
                }
            } catch(e){}
            return cfg;
        }
        function notifyDeliver(message, level){
            var ts = _nnow();
            var payload = { text: message, level: level||'info', source: 'choco-notify-dispatcher', ts: Date.now() };
            var pPortal = Promise.all(LOCALHOST_BASES.map(function(b){ return _nhttp('POST', b + '/api/tododata', payload, 4000); })).then(function(rs){
                return rs.some(function(r){ return r && r.ok; });
            }).catch(function(){ return false; });
            var sharedOk = false, logOk = false;
            try {
                var line = '\n['+ts+'] ['+String(level||'info').toUpperCase()+'] '+message;
                [path.join(PROJECT_ROOT,'data','agent_memory','shared.md'),
                 'C:\\\\Users\\\\User\\\\airflow_migration_project\\\\data\\\\agent_memory\\\\shared.md',
                 '/mnt/c/Users/User/airflow_migration_project/data/agent_memory/shared.md'].forEach(function(fp){ if(_nappend(fp,line)) sharedOk=true; });
                var wline = ts.replace('T',' ').replace('Z','') + ' ['+String(level||'info').toUpperCase()+'] notify: '+message+'\n';
                [path.join(PROJECT_ROOT,'web.log'),
                 'C:\\\\Users\\\\User\\\\airflow_migration_project\\\\web.log',
                 '/mnt/c/Users/User/airflow_migration_project/web.log'].forEach(function(fp){ if(_nappend(fp,wline)) logOk=true; });
            } catch(e){}
            return pPortal.then(function(portalOk){ return {portal:portalOk, shared:sharedOk, log:logOk}; });
        }
        function notifyOnce(key, message, level){
            var now = Date.now();
            if (notifyState.dedupe[key] && (now - notifyState.dedupe[key]) < 30*60*1000) return Promise.resolve({deduped:true});
            notifyState.dedupe[key] = now;
            notifyState.lastAlerts.push({ts:_nnow(),key:key,level:level||'info',message:String(message).slice(0,500)});
            if (notifyState.lastAlerts.length>50) notifyState.lastAlerts = notifyState.lastAlerts.slice(-50);
            return notifyDeliver(message, level);
        }
        function notifyCheckAirflow(cfg){
            if (!cfg.notify_airflow_fail) return Promise.resolve([]);
            return _nhttp('GET','http://127.0.0.1:8091/api/v2/dags?only_active=true&limit=100', null, 5000).then(function(r){
                if (!r.ok) return ['airflow_api_unreachable status=' + r.status + ' err=' + (r.error||'')];
                try {
                    var j = JSON.parse(r.body||'{}');
                    var dags = j.dags || [];
                    var bad = [];
                    dags.forEach(function(d){ if (d && d.has_import_errors) bad.push('import_error:'+d.dag_id); });
                    return bad;
                } catch(e){ return []; }
            }).catch(function(e){ return ['airflow_check_error:'+String(e&&e.message||e)]; });
        }
        function notifyCheckServices(cfg){
            if (!cfg.notify_services) return Promise.resolve([]);
            var targets = [{name:'portal-80',host:'127.0.0.1',port:80},{name:'airflow-8091',host:'127.0.0.1',port:8091},{name:'proxy-8081',host:'127.0.0.1',port:8081}];
            return Promise.all(targets.map(function(t){
                return new Promise(function(resolve){
                    var s = require('net').createConnection({host:t.host, port:t.port}, function(){ try{s.destroy();}catch(e){} resolve(null); });
                    s.setTimeout(2500);
                    s.on('timeout', function(){ try{s.destroy();}catch(e){} resolve('service_timeout:'+t.name); });
                    s.on('error', function(e){ resolve('service_down:'+t.name+':'+String(e&&e.code||e.message||e)); });
                });
            })).then(function(rs){ return rs.filter(Boolean); });
        }
        function notifyCheckMemory(cfg){
            if (!cfg.notify_memory) return Promise.resolve([]);
            try {
                var os = require('os');
                var total=os.totalmem(), free=os.freemem();
                var usedPct = total? ((total-free)/total*100):0;
                if (usedPct > 85) return Promise.resolve(['memory_high:'+usedPct.toFixed(1)+'%']);
            } catch(e){}
            return Promise.resolve([]);
        }
        function notifyRun(){
            var cfg = notifyResolveConfig();
            notifyState.lastRun = _nnow();
            notifyState.lastConfig = cfg;
            return Promise.all([notifyCheckAirflow(cfg), notifyCheckServices(cfg), notifyCheckMemory(cfg)]).then(function(parts){
                var issues = [].concat(parts[0]||[], parts[1]||[], parts[2]||[]);
                notifyState.lastOk = _nnow();
                notifyState.lastIssueCount = issues.length;
                if (!issues.length) return {ok:true, issues:[], cfg:cfg};
                var jobs = issues.slice(0,15).map(function(msg){
                    var level = /down|unreachable|high|error/i.test(msg) ? 'warn' : 'info';
                    return notifyOnce('issue:'+msg, '[notify-dispatcher] ' + msg, level);
                });
                return Promise.all(jobs).then(function(){ return {ok:true, issues:issues, cfg:cfg}; });
            }).catch(function(e){
                notifyState.lastError = String(e&&e.message||e);
                return {ok:false, error: notifyState.lastError};
            });
        }
        // API
        try {
            if (typeof fileAuth === 'function'){
                app.get('/api/notify/status', fileAuth, function(req,res){ res.json({ok:true, now:_nnow(), state:notifyState, localhost_bases:LOCALHOST_BASES, endpoint:'/api/tododata'}); });
                app.post('/api/notify/test', fileAuth, function(req,res){
                    var msg = (req.body && req.body.message) ? String(req.body.message) : 'notification test (localhost fanout)';
                    var level = (req.body && req.body.level) ? String(req.body.level) : 'info';
                    notifyDeliver(msg, level).then(function(r){ res.json({ok:true, delivered:r, targets:LOCALHOST_BASES, message:msg, level:level}); })
                        .catch(function(e){ res.status(500).json({ok:false,error:String(e&&e.message||e)}); });
                });
                app.post('/api/notify/run', fileAuth, function(req,res){
                    notifyRun().then(function(r){ res.json(r); }).catch(function(e){ res.status(500).json({ok:false,error:String(e&&e.message||e)}); });
                });
            }
        } catch(e){ try{console.error('[notify-dispatcher] route error', e&&e.message||e);}catch(_){} }
        // schedule
        var _notifyTimer = null;
        function _notifySchedule(){
            try { if (_notifyTimer) clearInterval(_notifyTimer); } catch(e){}
            var cfg = notifyResolveConfig();
            var ms = Math.max(1, (cfg.notify_interval_min||15)) * 60 * 1000;
            _notifyTimer = setInterval(function(){ try{ notifyRun(); }catch(e){ notifyState.lastError=String(e&&e.message||e);} }, ms);
            if (_notifyTimer && _notifyTimer.unref) _notifyTimer.unref();
            // initial delayed run
            setTimeout(function(){ try{ notifyRun(); }catch(e){} }, 8000).unref && setTimeout(function(){ try{ notifyRun(); }catch(e){} }, 8000);
        }
        _notifySchedule();
        try { console.log('[notify-dispatcher] active (localhost fanout 127.0.0.1,localhost,::1), interval honors notify settings'); } catch(e){}
    } catch(e){ try{console.error('[notify-dispatcher] init failed', e&&e.stack||e);}catch(_){} }
})();

'''
s = P.read_text(encoding='utf-8', errors='replace')
if MARK not in s:
    print('MARK_NOT_FOUND'); sys.exit(2)
if 'initNotifyDispatcher' in s:
    print('ALREADY_PRESENT'); sys.exit(0)
out = s.replace(MARK, BLOCK + '\n' + MARK)
P.write_text(out, encoding='utf-8')
print('inserted', len(out))

# time: real 2026-12-16T04:04:04.453Z  |  warped 2026-12-16T04:04:25.695Z (+00:00:13.026)  |  5.0x  |  saved 13.026s  |  real 00:00:06.513  |  modelled 00:00:19.539  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
