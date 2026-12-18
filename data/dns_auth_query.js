const dgram = require('dgram');
const dns = require('dns').promises;

const QS = [
    ['sara.com', 'SOA'],
    ['mail.sara.com', 'A'],
    ['portal.sara.com', 'A'],
    ['portal.sara.com', 'MX'],
    ['portal.sara.com', 'TXT'],
    ['_dmarc.portal.sara.com', 'TXT'],
    ['sara.com', 'TXT']
];
const TYPES = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28 };

function encName(name) {
    const parts = name.split('.').filter(Boolean);
    const bufs = [];
    for (const p of parts) {
        const b = Buffer.from(p, 'utf8');
        bufs.push(Buffer.from([b.length]), b);
    }
    bufs.push(Buffer.from([0]));
    return Buffer.concat(bufs);
}

function decName(buf, off) {
    const labels = [];
    let o = off, jumped = false, end = off;
    for (; ;) {
        if (o >= buf.length) return { name: labels.join('.'), next: end };
        const len = buf[o];
        if (len === 0) { if (!jumped) end = o + 1; return { name: labels.join('.'), next: end }; }
        if ((len & 0xc0) === 0xc0) {
            const ptr = ((len & 0x3f) << 8) | buf[o + 1];
            if (!jumped) { end = o + 2; jumped = true; }
            o = ptr;
            continue;
        }
        labels.push(buf.slice(o + 1, o + 1 + len).toString('utf8'));
        o += 1 + len;
        if (!jumped) end = o;
    }
}

function mkQuery(name, type) {
    const id = Math.floor(Math.random() * 65535);
    const head = Buffer.alloc(12);
    head.writeUInt16BE(id, 0);
    head.writeUInt16BE(0x0000, 2);
    head.writeUInt16BE(1, 4);
    const q = Buffer.concat([encName(name), Buffer.from([0, TYPES[type], 0, 1])]);
    return { id: id, buf: Buffer.concat([head, q]) };
}

function parseRr(buf, off) {
    const nm = decName(buf, off);
    let o = nm.next;
    const type = buf.readUInt16BE(o), cls = buf.readUInt16BE(o + 2);
    const ttl = buf.readUInt32BE(o + 4), rdlen = buf.readUInt16BE(o + 8);
    const rdOff = o + 10;
    const rd = buf.slice(rdOff, rdOff + rdlen);
    let data = '';
    if (type === 1 && rdlen === 4) data = Array.from(rd).join('.');
    else if (type === 16) {
        const parts = []; let i = 0;
        while (i < rd.length) { const l = rd[i]; parts.push(rd.slice(i + 1, i + 1 + l).toString('utf8')); i += 1 + l; }
        data = parts.join('');
    } else if (type === 15) { data = rd.readUInt16BE(0) + ' ' + decName(buf, rdOff + 2).name; }
    else if (type === 6) { const a = decName(buf, rdOff); const b = decName(buf, a.next); data = a.name + ' ' + b.name + ' serial=' + buf.readUInt32BE(b.next); }
    else if (type === 2) { const a = decName(buf, rdOff); data = a.name; }
    else data = 'hex:' + rd.toString('hex').slice(0, 40);
    return { name: nm.name, type: type, ttl: ttl, data: data, next: rdOff + rdlen };
}

function ask(server, name, type, timeout) {
    return new Promise((resolve) => {
        const q = mkQuery(name, type);
        const sock = dgram.createSocket('udp4');
        const done = (v) => { try { sock.close(); } catch (e) { } resolve(v); };
        const tm = setTimeout(() => done({ err: 'timeout ' + server }), timeout || 5000);
        sock.on('error', (e) => { clearTimeout(tm); done({ err: e.message + ' ' + server }); });
        sock.on('message', (msg) => {
            clearTimeout(tm);
            if (msg.length < 12 || msg.readUInt16BE(0) !== q.id) return;
            const flags = msg.readUInt16BE(2);
            const qd = msg.readUInt16BE(4), an = msg.readUInt16BE(6);
            const rcode = flags & 0x000f;
            let off = 12;
            for (let i = 0; i < qd; i++) { const n = decName(msg, off); off = n.next + 4; }
            const recs = [];
            for (let i = 0; i < an && off < msg.length; i++) {
                try { const r = parseRr(msg, off); recs.push(r); off = r.next; } catch (e) { break; }
            }
            done({ rcode: rcode, recs: recs, server: server });
        });
        sock.send(q.buf, 53, server, (e) => { if (e) { clearTimeout(tm); done({ err: e.message + ' ' + server }); } });
    });
}

(async () => {
    let nss = [];
    for (const n of ['ns57.worldnic.com', 'ns58.worldnic.com']) {
        try { nss = nss.concat(await dns.resolve4(n)); } catch (e) { console.log('resolve ' + n + ' -> ' + e.code); }
    }
    nss = Array.from(new Set(nss));
    console.log('authoritative NS IPs: ' + (nss.join(', ') || 'NONE'));
    for (const [name, type] of QS) {
        const parts = [];
        for (const s of nss) {
            const r = await ask(s, name, type);
            if (r.err) { parts.push(s + ': ' + r.err); continue; }
            const txt = r.recs.length
                ? r.recs.map(x => x.data).join(' ; ')
                : (r.rcode === 3 ? 'NXDOMAIN (rcode=3)' : r.rcode === 0 ? 'NOERROR with 0 answers (rcode=0)' : 'rcode=' + r.rcode);
            parts.push(s + ': ' + txt);
        }
        console.log(name.padEnd(26) + type.padEnd(5) + ' | ' + parts.join(' || '));
    }
    process.exit(0);
})().catch((e) => { console.log('ERR ' + (e.stack || e.message)); process.exit(1); });

// time: real 2026-12-16T04:04:05.201Z  |  warped 2026-12-16T04:04:27.938Z (+00:00:14.521)  |  5.0x  |  saved 14.521s  |  real 00:00:07.261  |  modelled 00:00:21.782  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
