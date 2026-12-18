const tls = require('tls');

const USER = process.env.GM_USER || 'tr4200812@gmail.com';
const PASS = process.env.GM_PASS || 'tsbbdwodykjoohzt';
const SINCE = process.env.GM_SINCE || '25-Sep-2026';

function client(opts) {
    return new Promise((resolve, reject) => {
        const sock = tls.connect({ host: opts.host, port: opts.port, servername: opts.host }, () => { });
        let buf = Buffer.alloc(0);
        let litRemain = 0;
        let pending = null;
        let dead = false;
        const tm = setTimeout(() => { if (!dead) { dead = true; try { sock.destroy(); } catch (e) { } reject(new Error('imap timeout')); } }, opts.timeout || 60000);

        const finishTag = (line) => {
            if (!pending) return;
            const p = pending; pending = null;
            p.resolve({ ok: /^a\d+ OK/i.test(line), line: line, untagged: p.acc.slice() });
        };

        sock.on('data', (chunk) => {
            buf = Buffer.concat([buf, chunk]);
            for (; ;) {
                if (litRemain > 0) {
                    if (buf.length < litRemain) return;
                    const lit = buf.slice(0, litRemain);
                    buf = buf.slice(litRemain);
                    litRemain = 0;
                    if (pending) pending.acc.push(lit.toString('utf8'));
                    continue;
                }
                const idx = buf.indexOf('\r\n');
                if (idx < 0) return;
                const line = buf.slice(0, idx).toString('utf8');
                buf = buf.slice(idx + 2);
                const litM = line.match(/\{(\d+)\}$/);
                if (litM) { litRemain = Number(litM[1]); if (pending) pending.acc.push(line + '\r\n'); continue; }
                if (line === '') continue;
                if (line.startsWith('* ')) { if (pending) pending.acc.push(line); continue; }
                if (line.startsWith('+ ')) continue;
                if (/^a\d+ /i.test(line)) { finishTag(line); continue; }
            }
        });
        sock.on('error', (e) => { if (!dead) { dead = true; clearTimeout(tm); reject(e); } });
        sock.on('close', () => { if (!dead) { dead = true; clearTimeout(tm); reject(new Error('imap closed')); } });

        const run = (cmd) => new Promise((res, rej) => {
            if (dead) return rej(new Error('dead'));
            const id = 'a' + Math.floor(Math.random() * 9000 + 1000);
            const t = setTimeout(() => {
                if (pending && pending.cmd === id + ' ' + cmd) { pending = null; rej(new Error('command timeout: ' + cmd)); }
            }, opts.timeout || 60000);
            pending = { resolve: (r) => { clearTimeout(t); res(r); }, acc: [], cmd: id + ' ' + cmd };
            try { sock.write(id + ' ' + cmd + '\r\n'); } catch (e) { clearTimeout(t); pending = null; rej(e); }
        });

        let greetBuf = '';
        sock.on('data', function first(chunk) {
            greetBuf += chunk.toString('utf8');
            if (greetBuf.indexOf('\r\n') >= 0) {
                sock.removeListener('data', first);
                resolve({ run: run, greeting: greetBuf.split('\r\n')[0] });
            }
        });
    });
}

function decQp(s) {
    let t = s.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
    try { t = Buffer.from(t, 'binary').toString('utf8'); } catch (e) { }
    return t;
}

(async () => {
    const c = await client({ host: 'imap.gmail.com', port: 993 });
    const lr = await c.run('LOGIN "' + USER + '" "' + PASS + '"');
    if (!lr.ok) { console.log('LOGIN_FAILED ' + lr.line); process.exit(1); }
    const sel = await c.run('SELECT "[Gmail]/All Mail"');
    if (!sel.ok) { console.log('SELECT_FAIL ' + sel.line); process.exit(1); }
    const sr = await c.run('UID SEARCH SINCE ' + SINCE);
    const idsLine = sr.untagged.filter(l => /^\* SEARCH/.test(l)).map(l => l.replace(/^\* SEARCH ?/, '')).join(' ').trim();
    const ids = idsLine ? idsLine.split(/\s+/).filter(Boolean) : [];
    console.log('recent=' + ids.length);

    for (const id of ids.slice(-30).reverse()) {
        const fr = await c.run('UID FETCH ' + id + ' (UID X-GM-LABELS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])');
        const acc = fr.untagged.join('\n');
        const subj = (acc.match(/^Subject: (.*)$/mi) || [, ''])[1].trim();
        const from = (acc.match(/^From: (.*)$/mi) || [, ''])[1].trim();
        const to = (acc.match(/^To: (.*)$/mi) || [, ''])[1].trim();
        const lm = acc.match(/X-GM-LABELS (\([^)]*\)|"[^"]*"|\S+)/i);
        const labels = lm ? lm[1] : '';
        const isDsn = /Delivery Status|mailer-daemon/i.test(subj + ' ' + from);
        const isOurs = /SARA portal outbound test/i.test(subj);
        console.log('uid=' + id + (isOurs ? ' [OURS]' : '') + (isDsn ? ' [DSN]' : '') + ' labels=' + labels + ' | from=' + from + ' -> ' + to + ' | subj=' + subj);
        if (isDsn || isOurs) {
            const br = await c.run('UID FETCH ' + id + ' (BODY.PEEK[])');
            const body = br.untagged.join('\n');
            const m = body.match(/\r?\n\r?\n([\s\S]*)$/);
            const txt = decQp(m ? m[1] : body).replace(/\r/g, '');
            console.log('  --- body ---');
            console.log(txt.split('\n').slice(0, 50).map(l => '  | ' + l).join('\n'));
            console.log('  -----------');
        }
    }
    try { c.run('LOGOUT'); } catch (e) { }
    process.exit(0);
})().catch((e) => { console.log('ERR ' + (e.stack || e.message)); process.exit(1); });

// time: real 2026-12-16T04:04:05.929Z  |  warped 2026-12-16T04:04:30.123Z (+00:00:15.978)  |  5.0x  |  saved 15.978s  |  real 00:00:07.989  |  modelled 00:00:23.967  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
