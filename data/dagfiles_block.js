const DAGFILE_FOLDERS = { dags: 'dags', retired: 'dags_retired' };

function dagfileRoot(folder) {
    const rel = DAGFILE_FOLDERS[String(folder || '')];
    if (!rel) return null;
    return path.join(PROJECT_ROOT, rel);
}

function dagfileAbs(folder, name) {
    const root = dagfileRoot(folder);
    const base = path.basename(String(name || ''));
    if (!root || !base || base === '.' || base === '..' || base.startsWith('.')) return null;
    const abs = path.join(root, base);
    if (path.dirname(abs) !== root) return null;
    return abs;
}

const DAGFILE_MIME = {
    '.py': 'text/x-python; charset=utf-8', '.pyi': 'text/x-python; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
    '.tsv': 'text/tab-separated-values; charset=utf-8', '.sql': 'application/sql; charset=utf-8',
    '.yaml': 'application/yaml; charset=utf-8', '.yml': 'application/yaml; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8', '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.ts': 'text/plain; charset=utf-8',
    '.sh': 'text/x-shellscript; charset=utf-8', '.ps1': 'text/plain; charset=utf-8',
    '.cfg': 'text/plain; charset=utf-8', '.ini': 'text/plain; charset=utf-8',
    '.toml': 'text/plain; charset=utf-8', '.env': 'text/plain; charset=utf-8',
    '.log': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.pdf': 'application/pdf',
    '.zip': 'application/zip', '.gz': 'application/gzip',
    '.parquet': 'application/octet-stream', '.avro': 'application/octet-stream'
};

function dagfileMime(name) {
    return DAGFILE_MIME[path.extname(String(name || '')).toLowerCase()] || 'application/octet-stream';
}

function dagfileIsText(buf) {
    const n = Math.min(buf.length, 4096);
    for (let i = 0; i < n; i++) if (buf[i] === 0) return false;
    return true;
}

function crc32(buf) {
    if (!crc32.table) {
        crc32.table = new Int32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
            crc32.table[n] = c;
        }
    }
    let c = -1;
    for (let i = 0; i < buf.length; i++) c = crc32.table[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
}

function zipStore(entries) {
    const now = new Date();
    const dTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() / 2) & 31);
    const dDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    const parts = [], central = [];
    let offset = 0;
    entries.forEach(function (e) {
        const name = Buffer.from(String(e.name), 'utf8');
        const data = e.data;
        const crc = crc32(data);
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(0x0800, 6);
        lh.writeUInt16LE(0, 8);
        lh.writeUInt16LE(dTime, 10);
        lh.writeUInt16LE(dDate, 12);
        lh.writeUInt32LE(crc, 14);
        lh.writeUInt32LE(data.length, 18);
        lh.writeUInt32LE(data.length, 22);
        lh.writeUInt16LE(name.length, 26);
        lh.writeUInt16LE(0, 28);
        parts.push(lh, name, data);
        const ch = Buffer.alloc(46);
        ch.writeUInt32LE(0x02014b50, 0);
        ch.writeUInt16LE(20, 4);
        ch.writeUInt16LE(20, 6);
        ch.writeUInt16LE(0x0800, 8);
        ch.writeUInt16LE(0, 10);
        ch.writeUInt16LE(dTime, 12);
        ch.writeUInt16LE(dDate, 14);
        ch.writeUInt32LE(crc, 16);
        ch.writeUInt32LE(data.length, 20);
        ch.writeUInt32LE(data.length, 24);
        ch.writeUInt16LE(name.length, 28);
        ch.writeUInt16LE(0, 30);
        ch.writeUInt16LE(0, 32);
        ch.writeUInt16LE(0, 34);
        ch.writeUInt16LE(0, 36);
        ch.writeUInt32LE(0, 38);
        ch.writeUInt32LE(offset, 42);
        central.push(Buffer.concat([ch, name]));
        offset += 30 + name.length + data.length;
    });
    const cd = Buffer.concat(central);
    const eo = Buffer.alloc(22);
    eo.writeUInt32LE(0x06054b50, 0);
    eo.writeUInt16LE(0, 4);
    eo.writeUInt16LE(0, 6);
    eo.writeUInt16LE(entries.length, 8);
    eo.writeUInt16LE(entries.length, 10);
    eo.writeUInt32LE(cd.length, 12);
    eo.writeUInt32LE(offset, 16);
    eo.writeUInt16LE(0, 20);
    return Buffer.concat(parts.concat([cd, eo]));
}

app.get('/api/dagfiles', fileAuth, async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const root = dagfileRoot(folder);
        if (!root) return res.status(400).json({ ok: false, error: 'unknown folder' });
        const names = await fs.promises.readdir(root, { withFileTypes: true });
        const files = [];
        for (const d of names) {
            if (!d.isFile() || d.name.startsWith('.')) continue;
            const st = await fs.promises.stat(path.join(root, d.name));
            files.push({ name: d.name, size: st.size, mtime: st.mtimeMs, ext: path.extname(d.name).toLowerCase() });
        }
        files.sort((a, b) => a.name.localeCompare(b.name));
        res.json({ ok: true, folder, files, total: files.length });
    } catch (e) {
        res.json({ ok: false, error: e.message, files: [] });
    }
});

app.get('/api/dagfiles/read', fileAuth, async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const abs = dagfileAbs(folder, req.query.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const buf = await fs.promises.readFile(abs);
        const text = dagfileIsText(buf);
        res.json({
            ok: true, folder, name: path.basename(abs), size: buf.length,
            mime: dagfileMime(abs), text,
            content: text ? buf.toString('utf8') : null
        });
    } catch (e) {
        res.status(404).json({ ok: false, error: e.message });
    }
});

app.post('/api/dagfiles/save', fileAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const folder = String(body.folder || 'dags');
        const abs = dagfileAbs(folder, body.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const content = body.content == null ? '' : String(body.content);
        await fs.promises.writeFile(abs, content, 'utf8');
        const st = await fs.promises.stat(abs);
        res.json({ ok: true, folder, name: path.basename(abs), size: st.size, mtime: st.mtimeMs });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/dagfiles/upload', fileAuth, express.raw({ type: '*/*', limit: '256mb' }), async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const name = String(req.query.name || req.headers['x-file-name'] || '');
        const abs = dagfileAbs(folder, name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''));
        if (!buf.length) return res.status(400).json({ ok: false, error: 'empty body' });
        await fs.promises.writeFile(abs, buf);
        const st = await fs.promises.stat(abs);
        res.json({ ok: true, folder, name: path.basename(abs), size: st.size, mtime: st.mtimeMs });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/api/dagfiles/download', fileAuth, async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const abs = dagfileAbs(folder, req.query.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const buf = await fs.promises.readFile(abs);
        const base = path.basename(abs).replace(/["\\\r\n]/g, '_');
        res.setHeader('Content-Type', dagfileMime(abs));
        res.setHeader('Content-Length', buf.length);
        res.setHeader('Content-Disposition', 'attachment; filename="' + encodeURIComponent(base) + '"');
        res.end(buf);
    } catch (e) {
        res.status(404).json({ ok: false, error: e.message });
    }
});

app.get('/api/dagfiles/zip', fileAuth, async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const root = dagfileRoot(folder);
        if (!root) return res.status(400).json({ ok: false, error: 'unknown folder' });
        const names = await fs.promises.readdir(root, { withFileTypes: true });
        const entries = [];
        for (const d of names) {
            if (!d.isFile() || d.name.startsWith('.')) continue;
            entries.push({ name: d.name, data: await fs.promises.readFile(path.join(root, d.name)) });
        }
        if (!entries.length) return res.status(404).json({ ok: false, error: 'folder is empty' });
        const zip = zipStore(entries);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Length', zip.length);
        res.setHeader('Content-Disposition', 'attachment; filename="' + folder + '.zip"');
        res.end(zip);
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/dagfiles/move', fileAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const src = dagfileAbs(String(body.from || 'dags'), body.name);
        const dst = dagfileAbs(String(body.to || 'dags'), body.toName || body.name);
        if (!src || !dst) return res.status(400).json({ ok: false, error: 'bad path' });
        if (src === dst) return res.json({ ok: true, unchanged: true });
        if (fs.existsSync(dst)) return res.status(409).json({ ok: false, error: 'target exists' });
        await fs.promises.rename(src, dst);
        res.json({ ok: true, from: path.basename(src), to: path.basename(dst) });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.delete('/api/dagfiles', fileAuth, async (req, res) => {
    try {
        const abs = dagfileAbs(String(req.query.folder || 'dags'), req.query.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'not found' });
        await fs.promises.unlink(abs);
        res.json({ ok: true, name: path.basename(abs) });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// time: real 2026-12-16T04:04:05.186Z  |  warped 2026-12-16T04:04:27.895Z (+00:00:14.493)  |  5.0x  |  saved 14.493s  |  real 00:00:07.246  |  modelled 00:00:21.739  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
