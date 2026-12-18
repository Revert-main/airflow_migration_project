const tls = require('tls');

const USER = process.env.GM_USER || 'tr4200812@gmail.com';
const PASS = process.env.GM_PASS || 'tsbbdwodykjoohzt';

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

async function searchIds(c, folder, query) {
    const sel = await c.run('SELECT "' + folder + '"');
    if (!sel.ok) return { ok: false, line: sel.line, ids: [] };
    const sr = await c.run('UID SEARCH ' + query);
    const idsLine = sr.untagged.filter(l => /^\* SEARCH/.test(l)).map(l => l.replace(/^\* SEARCH ?/, '')).join(' ').trim();
    return { ok: true, ids: idsLine ? idsLine.split(/\s+/).filter(Boolean) : [] };
}

async function bodyOf(c, id) {
    const br = await c.run('UID FETCH ' + id + ' (BODY.PEEK[])');
    const raw = br.untagged.join('\n');
    const m = raw.match(/\r?\n\r?\n([\s\S]*)$/);
    return decQp(m ? m[1] : raw);
}

(async () => {
    const c = await client({ host: 'imap.gmail.com', port: 993 });
    const lr = await c.run('LOGIN "' + USER + '" "' + PASS + '"');
    if (!lr.ok) { console.log('LOGIN_FAILED ' + lr.line); process.exit(1); }

    const dsn = await searchIds(c, '[Gmail]/All Mail', 'SINCE 25-Sep-2026 HEADER SUBJECT "Delivery Status"');
    console.log('=== DSN messages today: ' + dsn.ids.join(','));
    for (const id of dsn.ids) {
        const b = await bodyOf(c, id);
        const lines = b.split('\n');
        console.log('--- DSN uid=' + id + ' lines=' + lines.length);
        const want = lines.filter(l => /^(Final-Recipient|Original-Recipient|Action|Status|Diagnostic-Code|Remote-MTA|Reporting-MTA|Arrival-Date|Subject|To|From|Message-ID|In-Reply-To|UA.*Failure|X-Failed|This is an automatically generated|Your message|localhost|sara)/i.test(l.trim()));
        console.log(want.map(l => '  | ' + l.trim()).join('\n'));
        const idx = lines.findIndex(l => /^Final-Recipient/i.test(l.trim()));
        if (idx >= 0) console.log('  ~~~\n' + lines.slice(idx, idx + 25).map(l => '  > ' + l).join('\n'));
    }

    const inb = await searchIds(c, 'INBOX', 'SINCE 20-Sep-2026');
    console.log('=== INBOX uids since 20-Sep: count=' + inb.ids.length + ' sample=' + inb.ids.slice(-8).join(','));
    const inbOur = await searchIds(c, 'INBOX', 'HEADER SUBJECT "SARA portal outbound test"');
    console.log('=== INBOX our subjects: count=' + inbOur.ids.length);

    const sb = await searchIds(c, 'Spambox', 'ALL');
    console.log('=== Spambox count=' + sb.ids.length);
    for (const id of sb.ids.slice(-6)) {
        const fr = await c.run('UID FETCH ' + id + ' (UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])');
        const acc = fr.untagged.join('\n');
        const subj = (acc.match(/^Subject: (.*)$/mi) || [, ''])[1].trim();
        const from = (acc.match(/^From: (.*)$/mi) || [, ''])[1].trim();
        const date = (acc.match(/^Date: (.*)$/mi) || [, ''])[1].trim();
        console.log('  uid=' + id + ' from=' + from + ' | subj=' + subj + ' | date=' + date);
    }

    const dup = await searchIds(c, '[Gmail]/All Mail', 'HEADER MESSAGE-ID "1790346029897.nvp8gl4v@sara.com"');
    console.log('=== copies of our self-send Message-ID: ' + dup.ids.join(',') + ' (count=' + dup.ids.length + ')');

    try { c.run('LOGOUT'); } catch (e) { }
    process.exit(0);
})().catch((e) => { console.log('ERR ' + (e.stack || e.message)); process.exit(1); });

// time: real 2026-12-16T04:04:05.930Z  |  warped 2026-12-16T04:04:30.127Z (+00:00:15.981)  |  5.0x  |  saved 15.981s  |  real 00:00:07.990  |  modelled 00:00:23.971  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
