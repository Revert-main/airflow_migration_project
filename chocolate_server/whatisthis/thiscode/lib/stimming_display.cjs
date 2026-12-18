'use strict';

/* ===========================================================================
   stimming_display — non-intrusive bot output display (no popups).
   
   Provides a steady stream of status/debug/output that bots can write to
   and UIs can poll/stream without modal dialogs or popup windows.
   Designed for continuous "stimming" style feedback — the kind of
   repetitive, soothing status updates that keep a bot's operator informed
   without demanding attention.
   =========================================================================== */

const fs = require('fs');
const path = require('path');

const STIMMING_ROOT = 'E:\\airflow_migration_project\\unified_system\\stimming';
const STREAMS_DIR = path.join(STIMMING_ROOT, 'streams');
const SUBSCRIBERS_DIR = path.join(STIMMING_ROOT, 'subscribers');

[STIMMING_ROOT, STREAMS_DIR, SUBSCRIBERS_DIR].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

/* ---- In-memory ring buffer for each stream (persisted periodically) ---- */
const STREAM_BUFFERS = new Map(); // streamId -> { messages: [], maxSize: 1000 }
const PERSIST_INTERVAL_MS = 5000;
const MAX_MESSAGES_PER_STREAM = 1000;

function getStreamPath(streamId) {
    const safeId = streamId.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(STREAMS_DIR, `${safeId}.json`);
}

function loadStream(streamId) {
    if (STREAM_BUFFERS.has(streamId)) return STREAM_BUFFERS.get(streamId);
    const filePath = getStreamPath(streamId);
    let messages = [];
    if (fs.existsSync(filePath)) {
        try {
            const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            messages = data.messages || [];
        } catch (e) { }
    }
    const buffer = { messages, maxSize: MAX_MESSAGES_PER_STREAM };
    STREAM_BUFFERS.set(streamId, buffer);
    return buffer;
}

function persistStream(streamId) {
    const buffer = STREAM_BUFFERS.get(streamId);
    if (!buffer) return;
    const filePath = getStreamPath(streamId);
    try {
        fs.writeFileSync(filePath, JSON.stringify({ messages: buffer.messages, updated: Date.now() }), 'utf8');
    } catch (e) { }
}

/* Periodic persistence */
setInterval(() => {
    STREAM_BUFFERS.forEach((_, streamId) => persistStream(streamId));
}, PERSIST_INTERVAL_MS);

/* ---- Core stimming functions ---- */

/**
 * Append a message to a stimming stream.
 * @param {string} streamId - Unique stream identifier (e.g., 'bot:photal', 'dag:sync', 'system:health')
 * @param {object} message - Message object
 * @param {string} message.type - 'info' | 'debug' | 'warn' | 'error' | 'metric' | 'progress' | 'heartbeat'
 * @param {string} message.text - Human-readable text
 * @param {object} [message.data] - Optional structured data
 * @param {string} [message.source] - Source identifier (bot name, DAG id, etc.)
 * @param {number} [message.level] - Verbosity level (0=always, 1=verbose, 2=debug)
 */
function stim(streamId, message) {
    const buffer = loadStream(streamId);
    const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: Date.now(),
        type: message.type || 'info',
        text: message.text || '',
        data: message.data || null,
        source: message.source || streamId,
        level: message.level || 0
    };
    buffer.messages.push(entry);
    if (buffer.messages.length > buffer.maxSize) {
        buffer.messages.shift();
    }
    /* Notify subscribers (if any) */
    notifySubscribers(streamId, entry);
    return entry;
}

/**
 * Get recent messages from a stream.
 * @param {string} streamId
 * @param {object} [options]
 * @param {number} [options.limit=100] - Max messages to return
 * @param {number} [options.since] - Only messages after this timestamp
 * @param {string[]} [options.types] - Filter by message types
 * @param {number} [options.maxLevel] - Max verbosity level to include
 */
function getStim(streamId, options = {}) {
    const buffer = loadStream(streamId);
    const { limit = 100, since = 0, types = null, maxLevel = 2 } = options;
    let messages = buffer.messages
        .filter(m => m.timestamp >= since)
        .filter(m => m.level <= maxLevel);
    if (types && types.length) {
        const typeSet = new Set(types);
        messages = messages.filter(m => typeSet.has(m.type));
    }
    return messages.slice(-limit);
}

/**
 * Get all active stream IDs.
 */
function listStreams() {
    const files = fs.readdirSync(STREAMS_DIR).filter(f => f.endsWith('.json'));
    return files.map(f => f.replace('.json', ''));
}

/* ---- Subscriber system for real-time UI updates ---- */

function subscribe(streamId, callback) {
    const subFile = path.join(SUBSCRIBERS_DIR, `${streamId}.json`);
    let subs = [];
    if (fs.existsSync(subFile)) {
        try { subs = JSON.parse(fs.readFileSync(subFile, 'utf8')); } catch (e) { }
    }
    const subId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    subs.push({ id: subId, callback: callback.toString(), registered: Date.now() });
    fs.writeFileSync(subFile, JSON.stringify(subs, null, 2));
    return subId;
}

function unsubscribe(streamId, subId) {
    const subFile = path.join(SUBSCRIBERS_DIR, `${streamId}.json`);
    if (!fs.existsSync(subFile)) return;
    try {
        let subs = JSON.parse(fs.readFileSync(subFile, 'utf8'));
        subs = subs.filter(s => s.id !== subId);
        fs.writeFileSync(subFile, JSON.stringify(subs, null, 2));
    } catch (e) { }
}

function notifySubscribers(streamId, entry) {
    const subFile = path.join(SUBSCRIBERS_DIR, `${streamId}.json`);
    if (!fs.existsSync(subFile)) return;
    try {
        const subs = JSON.parse(fs.readFileSync(subFile, 'utf8'));
        subs.forEach(sub => {
            try {
                const fn = eval(`(${sub.callback})`);
                if (typeof fn === 'function') fn(entry);
            } catch (e) { }
        });
    } catch (e) { }
}

/* ---- Convenience methods for common bot patterns ---- */

/** Heartbeat / alive signal */
function heartbeat(streamId, source, data = {}) {
    return stim(streamId, { type: 'heartbeat', text: 'alive', source, data, level: 0 });
}

/** Progress update (0-100) */
function progress(streamId, source, percent, text, data = {}) {
    return stim(streamId, { type: 'progress', text: text || `${percent}%`, source, data: { ...data, percent }, level: 0 });
}

/** Metric value */
function metric(streamId, source, name, value, unit = '', data = {}) {
    return stim(streamId, { type: 'metric', text: `${name}: ${value}${unit}`, source, data: { ...data, metric: name, value, unit }, level: 0 });
}

/** Structured log line */
function log(streamId, source, text, type = 'info', data = {}) {
    return stim(streamId, { type, text, source, data, level: type === 'debug' ? 2 : (type === 'warn' ? 1 : 0) });
}

/** Error with optional stack */
function error(streamId, source, text, err = null, data = {}) {
    return stim(streamId, { type: 'error', text, source, data: { ...data, error: err?.message, stack: err?.stack }, level: 0 });
}

/** Clear a stream */
function clearStream(streamId) {
    const buffer = loadStream(streamId);
    buffer.messages = [];
    persistStream(streamId);
}

/* ---- HTTP route registration for portal integration ---- */

function registerStimmingRoutes({ pageGet, pagePost, fileAuth }) {
    /* List all streams */
    pageGet('/thiscode/stimming/streams', fileAuth, async (req, res) => {
        try {
            const streams = listStreams().map(id => {
                const buf = loadStream(id);
                return { id, messageCount: buf.messages.length, lastMessage: buf.messages[buf.messages.length - 1] || null };
            });
            return res.json({ ok: true, streams });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Get messages from a stream */
    pageGet('/thiscode/stimming/:streamId', fileAuth, async (req, res) => {
        try {
            const { limit = 100, since = 0, types, maxLevel = 2 } = req.query;
            const messages = getStim(req.params.streamId, {
                limit: parseInt(limit, 10),
                since: parseInt(since, 10),
                types: types ? types.split(',') : null,
                maxLevel: parseInt(maxLevel, 10)
            });
            return res.json({ ok: true, streamId: req.params.streamId, messages });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Append to stream (bots use this) */
    pagePost('/thiscode/stimming/:streamId', fileAuth, async (req, res) => {
        try {
            const { type, text, data, source, level } = req.body || {};
            if (!text) return res.status(400).json({ ok: false, error: 'text required' });
            const entry = stim(req.params.streamId, { type, text, data, source, level });
            return res.json({ ok: true, entry });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Convenience endpoints */
    pagePost('/thiscode/stimming/:streamId/heartbeat', fileAuth, async (req, res) => {
        try {
            const { source, data } = req.body || {};
            const entry = heartbeat(req.params.streamId, source || 'unknown', data);
            return res.json({ ok: true, entry });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/thiscode/stimming/:streamId/progress', fileAuth, async (req, res) => {
        try {
            const { source, percent, text, data } = req.body || {};
            if (percent === undefined) return res.status(400).json({ ok: false, error: 'percent required' });
            const entry = progress(req.params.streamId, source || 'unknown', percent, text, data);
            return res.json({ ok: true, entry });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/thiscode/stimming/:streamId/metric', fileAuth, async (req, res) => {
        try {
            const { source, name, value, unit, data } = req.body || {};
            if (!name || value === undefined) return res.status(400).json({ ok: false, error: 'name and value required' });
            const entry = metric(req.params.streamId, source || 'unknown', name, value, unit, data);
            return res.json({ ok: true, entry });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/thiscode/stimming/:streamId/log', fileAuth, async (req, res) => {
        try {
            const { source, text, type = 'info', data } = req.body || {};
            if (!text) return res.status(400).json({ ok: false, error: 'text required' });
            const entry = log(req.params.streamId, source || 'unknown', text, type, data);
            return res.json({ ok: true, entry });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/thiscode/stimming/:streamId/error', fileAuth, async (req, res) => {
        try {
            const { source, text, error: err, data } = req.body || {};
            if (!text) return res.status(400).json({ ok: false, error: 'text required' });
            const entry = error(req.params.streamId, source || 'unknown', text, err, data);
            return res.json({ ok: true, entry });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/thiscode/stimming/:streamId/clear', fileAuth, async (req, res) => {
        try {
            clearStream(req.params.streamId);
            return res.json({ ok: true, cleared: true });
        } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
    });

    /* SSE endpoint for real-time streaming (no popups, just stream) */
    pageGet('/thiscode/stimming/:streamId/stream', fileAuth, async (req, res) => {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders();

        const streamId = req.params.streamId;
        let lastIndex = 0;

        /* Send existing messages first */
        const buffer = loadStream(streamId);
        buffer.messages.forEach(msg => {
            res.write(`data: ${JSON.stringify(msg)}\n\n`);
        });
        lastIndex = buffer.messages.length;

        /* Watch for new messages */
        const interval = setInterval(() => {
            const buf = loadStream(streamId);
            while (lastIndex < buf.messages.length) {
                res.write(`data: ${JSON.stringify(buf.messages[lastIndex])}\n\n`);
                lastIndex++;
            }
        }, 500);

        req.on('close', () => {
            clearInterval(interval);
        });
    });
}

module.exports = {
    stim,
    getStim,
    listStreams,
    heartbeat,
    progress,
    metric,
    log,
    error,
    clearStream,
    registerStimmingRoutes,
    subscribe,
    unsubscribe
};

// time: real 2026-12-16T04:04:04.425Z  |  warped 2026-12-16T04:04:25.612Z (+00:00:12.972)  |  5.0x  |  saved 12.972s  |  real 00:00:06.485  |  modelled 00:00:19.457  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
