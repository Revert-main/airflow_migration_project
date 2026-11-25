// ---------------------------------------------------------------------------
// File        : chocolate_server/whoisthis.cjs
// Description : WhoisThis — free tokenless brain (MiMo free + skills memory).
//               No billing. Owner / invited users only. Local fallback always.
// ---------------------------------------------------------------------------
'use strict';

const crypto = require('crypto');
const os = require('os');
const fs = require('fs');
const path = require('path');

const BOOTSTRAP_URL = 'https://api.xiaomimimo.com/api/free-ai/bootstrap';
const MIMO_CHAT_URL = 'https://api.xiaomimimo.com/api/free-ai/openai/chat';
const MIMO_SYSTEM_MARKER =
    'You are MiMoCode, an interactive CLI tool that helps users with software engineering tasks.';
const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
];
const JWT_FALLBACK_TTL_MS = 3000000;
const JWT_EXPIRY_BUFFER_MS = 300000;
const MODEL = 'mimo-auto';
const POLLINATIONS_URL = 'https://text.pollinations.ai/openai';
const POLLINATIONS_MODEL = 'openai';
const NAME = 'WhoisThis';
const FREE = true;
const BILLING = false;
let lastFreeSource = '';

let cachedJwt = null;
let jwtExpiresAt = 0;
let lastSource = 'local';
let lastError = '';
let sessionId = 'ses_' + Math.random().toString(36).slice(2, 26);
let skillsCache = null;
let skillsAt = 0;
let localChat = null;
let knowledgeText = '';

function randomUserAgent() {
    return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

let anonFp = null;
function fingerprint() {
    // privacy: random per-process id — never send hostname/cpu/username (no machine or user fingerprinting)
    if (!anonFp) anonFp = crypto.createHash('sha256').update(crypto.randomBytes(32)).digest('hex');
    return anonFp;
}

function parseJwtExp(jwt) {
    try {
        const parts = jwt.split('.');
        if (parts.length < 2) return 0;
        const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
        if (payload.exp) return payload.exp * 1000;
    } catch (e) { /* ignore */ }
    return Date.now() + JWT_FALLBACK_TTL_MS;
}

function resetJwtCache() {
    cachedJwt = null;
    jwtExpiresAt = 0;
}

async function fetchJwt() {
    const res = await fetch(BOOTSTRAP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': randomUserAgent() },
        body: JSON.stringify({ client: fingerprint() })
    });
    if (!res.ok) throw new Error('MiMo bootstrap failed: ' + res.status);
    const data = await res.json().catch(() => ({}));
    if (!data.jwt) throw new Error('MiMo bootstrap returned no JWT');
    return data.jwt;
}

async function getJwt() {
    if (cachedJwt && Date.now() < jwtExpiresAt - JWT_EXPIRY_BUFFER_MS) return cachedJwt;
    const jwt = await fetchJwt();
    cachedJwt = jwt;
    jwtExpiresAt = parseJwtExp(jwt);
    return jwt;
}

function injectMarker(messages) {
    const list = Array.isArray(messages) ? messages.slice() : [];
    const has = list.some(m => m && m.role === 'system' &&
        typeof m.content === 'string' && m.content.includes(MIMO_SYSTEM_MARKER));
    if (!has) list.unshift({ role: 'system', content: MIMO_SYSTEM_MARKER });
    return list;
}

function loadSkills(force) {
    const now = Date.now();
    if (!force && skillsCache && (now - skillsAt) < 120000) return skillsCache;
    const root = path.join('F:\\Users\\User\\airflow_migration_project', '.agents', 'skills');
    const out = [];
    try {
        for (const name of fs.readdirSync(root)) {
            const sk = path.join(root, name);
            try {
                if (!fs.statSync(sk).isDirectory()) continue;
            } catch (e) { continue; }
            const md = path.join(sk, 'SKILL.md');
            if (!fs.existsSync(md)) continue;
            const lines = fs.readFileSync(md, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
            let title = name;
            let desc = '';
            for (let i = 0; i < Math.min(lines.length, 20); i++) {
                const m = lines[i].match(/^name:\s*(.+)\s*$/i);
                if (m) { title = m[1].trim(); break; }
            }
            for (let i = 0; i < Math.min(lines.length, 30); i++) {
                const m = lines[i].match(/^description:\s*(.+)\s*$/i);
                if (m) {
                    desc = m[1].trim();
                    if (!desc) {
                        for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
                            const t = lines[j].trim();
                            if (t && t !== '**' && !t.startsWith('---')) { desc = t.replace(/\*\*/g, ''); break; }
                        }
                    }
                    break;
                }
            }
            if (desc.length > 140) desc = desc.slice(0, 137) + '…';
            out.push({ name: title, description: desc });
        }
    } catch (e) { /* optional */ }
    out.sort((a, b) => a.name.localeCompare(b.name));
    skillsCache = out;
    skillsAt = now;
    return out;
}

function buildSystem(memoryRows) {
    const skills = loadSkills(false);
    const skillLines = skills.slice(0, 40).map(s =>
        '- ' + s.name + (s.description ? ': ' + s.description : '')
    ).join('\n');
    const memLines = (memoryRows || []).slice(0, 30).map(r =>
        r.key + ' = ' + String(r.value || '').slice(0, 160)
    ).join('\n');
    return [
        MIMO_SYSTEM_MARKER,
        '',
        'Identity: You are ' + NAME + ' (ThisisWho / WhoisThis) on Sara-Infinity local dashboard.',
        'Access model: token-free, no billing, no payment, no subscription — owner + invited users only.',
        'Engine: free tokenless AI (MiMo free first, Pollinations free fallback) with local skill memory modules.',
        'Reply in the same language as the user (Thai or English). Be concise, practical, warm.',
        'Do not invent prices, plans, or payment flows. Never ask for credit cards.',
        '',
        'Installed skills (memory modules):',
        skillLines || '(none)',
        '',
        'Bot memory facts:',
        memLines || '(none)',
        knowledgeText ? ('\nLocal dashboard knowledge:\n' + knowledgeText) : '',
        '',
        'Current dual clock:',
        'UTC-5 ' + new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 19).replace('T', ' '),
        'UTC-4 ' + new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 19).replace('T', ' '),
        'UTC+7 ' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ')
    ].join('\n');
}

function setKnowledge(text) {
    knowledgeText = String(text || '').slice(0, 6000);
}

async function callMimo(systemText, history) {
    const jwt = await getJwt();
    const messages = [{ role: 'system', content: systemText }];
    const hist = Array.isArray(history) ? history.slice(-12) : [];
    for (const h of hist) {
        if (!h || !h.text) continue;
        messages.push({
            role: h.role === 'user' ? 'user' : 'assistant',
            content: String(h.text).slice(0, 2000)
        });
    }
    const body = JSON.stringify({
        model: MODEL,
        messages: injectMarker(messages),
        max_tokens: 1024,
        temperature: 0.7,
        stream: false
    });
    const headers = {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + jwt,
        'X-Mimo-Source': 'mimocode-cli-free',
        'User-Agent': randomUserAgent(),
        'x-session-affinity': sessionId,
        'Accept': 'application/json'
    };

    async function once(token) {
        const h = Object.assign({}, headers, { Authorization: 'Bearer ' + token });
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), 45000);
        try {
            return await fetch(MIMO_CHAT_URL, {
                method: 'POST', headers: h, body, signal: ac.signal
            });
        } finally {
            clearTimeout(t);
        }
    }

    let res = await once(jwt);
    if (res.status === 401 || res.status === 403) {
        resetJwtCache();
        const fresh = await getJwt();
        res = await once(fresh);
    }
    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error('MiMo chat HTTP ' + res.status + (errText ? ' — ' + errText.slice(0, 180) : ''));
    }
    const data = await res.json().catch(() => ({}));
    const choice = data.choices && data.choices[0];
    const reply = choice && choice.message && (choice.message.content || choice.message.reasoning_content);
    if (!reply) throw new Error('MiMo returned empty content');
    return String(reply).trim().slice(0, 12000);
}

async function callPollinations(systemText, history) {
    const messages = [{ role: 'system', content: systemText }];
    const hist = Array.isArray(history) ? history.slice(-12) : [];
    for (const h of hist) {
        if (!h || !h.text) continue;
        messages.push({
            role: h.role === 'user' ? 'user' : 'assistant',
            content: String(h.text).slice(0, 2000)
        });
    }
    const body = JSON.stringify({
        model: POLLINATIONS_MODEL,
        messages,
        max_tokens: 1024,
        temperature: 0.7,
        stream: false
    });
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 45000);
    try {
        const res = await fetch(POLLINATIONS_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': randomUserAgent(),
                'Accept': 'application/json'
            },
            body,
            signal: ac.signal
        });
        if (!res.ok) {
            const errText = await res.text().catch(() => '');
            throw new Error('Pollinations HTTP ' + res.status + (errText ? ' — ' + errText.slice(0, 180) : ''));
        }
        const data = await res.json().catch(() => ({}));
        const choice = data.choices && data.choices[0];
        const reply = choice && choice.message && (choice.message.content || choice.message.reasoning_content);
        if (!reply) throw new Error('Pollinations returned empty content');
        return String(reply).trim().slice(0, 12000);
    } finally {
        clearTimeout(t);
    }
}

function setLocalHandler(fn) {
    localChat = typeof fn === 'function' ? fn : null;
}

async function chat(message, history, memoryRows) {
    const text = String(message || '').trim();
    if (!text) return { reply: '(empty)', source: 'local', free: FREE, billing: BILLING };

    const systemText = buildSystem(memoryRows);
    let firstErr = '';
    try {
        const reply = await callMimo(systemText, history);
        lastSource = 'mimo-free';
        lastFreeSource = 'mimo-free';
        lastError = '';
        return {
            reply,
            source: 'mimo-free',
            engine: NAME,
            model: MODEL,
            free: FREE,
            billing: BILLING,
            skills: loadSkills(false).length
        };
    } catch (e) {
        firstErr = e.message || String(e);
    }
    try {
        const reply = await callPollinations(systemText, history);
        lastSource = 'pollinations-free';
        lastFreeSource = 'pollinations-free';
        lastError = firstErr;
        return {
            reply,
            source: 'pollinations-free',
            engine: NAME,
            model: POLLINATIONS_MODEL,
            free: FREE,
            billing: BILLING,
            skills: loadSkills(false).length,
            mimo_error: firstErr
        };
    } catch (e) {
        lastError = (firstErr ? firstErr + ' | ' : '') + (e.message || String(e));
    }
    lastSource = 'local';
    lastFreeSource = 'local';
    if (localChat) {
        const local = await localChat(message);
        return {
            reply: local.reply || ('(local) ' + text),
            meta: local.meta || '',
            cmd: local.cmd || 'free',
            source: 'local',
            engine: NAME,
            free: FREE,
            billing: BILLING,
            fallback_reason: lastError
        };
    }
    return {
        reply: 'WhoisThis local: free AI offline — ' + lastError +
            '\nลองคำสั่งท้องถิ่น: help · skills · time · open hub · 2+2',
        source: 'local',
        engine: NAME,
        free: FREE,
        billing: BILLING,
        error: lastError
    };
}

function status() {
    return {
        name: NAME,
        aliases: ['ThisisWho', 'WhoisThis', 'WhoIsWho'],
        free: FREE,
        billing: BILLING,
        payment: false,
        model: lastFreeSource === 'pollinations-free' ? POLLINATIONS_MODEL : MODEL,
        last_source: lastSource,
        last_free_source: lastFreeSource,
        last_error: lastError,
        skills: loadSkills(false).length,
        jwt_cached: !!cachedJwt,
        session: sessionId,
        note: 'token-free · owner use · no sales plan'
    };
}

module.exports = {
    NAME,
    FREE,
    BILLING,
    MODEL,
    MIMO_SYSTEM_MARKER,
    chat,
    status,
    setLocalHandler,
    setKnowledge,
    loadSkills,
    resetJwtCache,
    getJwt
};
