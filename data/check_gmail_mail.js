const tls = require('tls');

const USER = process.env.GM_USER || 'tr4200812@gmail.com';
const PASS = process.env.GM_PASS || 'tsbbdwodykjoohzt';
const SUBJ = 'SARA portal outbound test';
const SINCE = process.env.GM_SINCE || '25-Sep-2026';

function client(opts) {
    return new Promise((resolve, reject) => {
        const sock = tls.connect({ host: opts.host, port: opts.port, servername: opts.host }, () => { });
        let buf = Buffer.alloc(0);
        let litRemain = 0, litAcc = [];
        let pending = null;
        let dead = false;
        const tm = setTimeout(() => { if (!dead) { dead = true; try { sock.destroy(); } catch (e) { } reject(new Error('imap timeout')); } }, opts.timeout || 40000);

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
                if (litM) {
                    litRemain = Number(litM[1]);
                    if (pending) pending.acc.push(line + '\r\n');
                    continue;
                }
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
            }, opts.timeout || 40000);
            pending = { resolve: (r) => { clearTimeout(t); res(r); }, acc: [], cmd: id + ' ' + cmd };
            try { sock.write(id + ' ' + cmd + '\r\n'); } catch (e) { clearTimeout(t); pending = null; rej(e); }
        });

        let greetBuf = '';
        sock.on('data', function first(chunk) {
            greetBuf += chunk.toString('utf8');
            if (greetBuf.indexOf('\r\n') >= 0) {
                sock.removeListener('data', first);
                resolve({ sock: sock, run: run, greeting: greetBuf.split('\r\n')[0] });
            }
        });
    });
}

function pickFolders(lines) {
    const out = [];
    for (const l of lines) {
        const m = l.match(/^\* LIST \(([^)]*)\) "([^"]*)" (.+)$/i);
        if (!m) continue;
        let name = m[3].trim();
        if (name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1);
        out.push({ flags: m[1] || '', name: name });
    }
    return out;
}

function hdr(acc, key) {
    const m = acc.join('').match(new RegExp('^' + key + ':\\s*(.*)$', 'mi'));
    return m ? m[1].trim() : '';
}

(async () => {
    const c = await client({ host: 'imap.gmail.com', port: 993 });
    console.log('greeting=' + c.greeting);
    const lr = await c.run('LOGIN "' + USER + '" "' + PASS + '"');
    if (!lr.ok) { console.log('LOGIN_FAILED ' + lr.line); process.exit(1); }
    console.log('LOGIN_OK user=' + USER);

    const lst = await c.run('LIST "" "*"');
    const folders = pickFolders(lst.untagged);
    console.log('folders=' + folders.length);

    let totalHits = 0;
    for (const f of folders) {
        if (/\\Noselect/i.test(f.flags)) continue;
        const sel = await c.run('SELECT "' + f.name + '"');
        if (!sel.ok) continue;
        const exists = (sel.untagged.find(l => /^\* \d+ EXISTS/.test(l)) || '').replace(/^\* (\d+) EXISTS.*/, '$1');
        const sr = await c.run('UID SEARCH SINCE ' + SINCE);
        const idsLine = sr.untagged.filter(l => /^\* SEARCH/.test(l)).map(l => l.replace(/^\* SEARCH ?/, '')).join(' ').trim();
        const ids = idsLine ? idsLine.split(/\s+/).filter(Boolean) : [];
        if (!ids.length) continue;
        console.log('--- folder=' + JSON.stringify(f.name) + ' exists=' + exists + ' recent=' + ids.length);
        for (const id of ids.slice(-40).reverse()) {
            const fr = await c.run('UID FETCH ' + id + ' (UID BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])');
            const from = hdr(fr.untagged, 'From');
            const to = hdr(fr.untagged, 'To');
            const subj = hdr(fr.untagged, 'Subject');
            const date = hdr(fr.untagged, 'Date');
            const isOurs = subj.toLowerCase().indexOf(SUBJ.toLowerCase()) >= 0;
            if (isOurs) totalHits++;
            console.log((isOurs ? '  [OURS] ' : '  -      ') + 'uid=' + id + ' from=' + from + ' -> to=' + to + ' | subj=' + subj + ' | date=' + date);
        }
    }
    console.log('TOTAL_OURS_IN_GMAIL=' + totalHits + ' (SINCE ' + SINCE + ')');
    try { c.run('LOGOUT'); } catch (e) { }
    process.exit(0);
})().catch((e) => { console.log('ERR ' + (e.stack || e.message)); process.exit(1); });

// time: real 2026-12-16T04:04:05.115Z  |  warped 2026-12-16T04:04:27.680Z (+00:00:14.349)  |  5.0x  |  saved 14.349s  |  real 00:00:07.175  |  modelled 00:00:21.524  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
