'use strict';

/* Sara <-> Duo identity fusion.

   Sara Modal is not a second actor standing next to Duo. It is Duo's way of
   working through the portal: the same identity file, the same memory home,
   the same owner rules. This module is the single place where that identity is
   read and where a Duo call is recognised, so every Sara write can be credited
   to Duo instead of to an anonymous "open" caller.

   The identity header is a claim, not a login. It is only honoured by fileAuth
   on a loopback/LAN request (the portal's existing gate), and it is validated
   against the live duo.json -- a caller cannot invent a new identity. */

const fs = require('fs');
const path = require('path');

const CANDIDATES = [
    'C:\\duo\\duo.json',
    '/mnt/c/duo/duo.json',
    path.join(process.env.DUO_HOME || '', 'duo.json')
].filter(Boolean);

let cache = { at: 0, data: null };
const TTL = 30_000;

function readIdentity() {
    const now = Date.now();
    if (cache.data && now - cache.at < TTL) return cache.data;
    let data = null;
    for (const file of CANDIDATES) {
        try {
            const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (parsed && parsed.identity) { data = parsed; break; }
        } catch (_) { /* try the next home */ }
    }
    cache = { at: now, data };
    return data;
}

function identity() {
    const d = readIdentity() || {};
    const i = d.identity || {};
    const name = String(i.name || 'photal');
    const official = String(i.official_name || 'duo-infinity');
    return {
        name,
        official_name: official,
        aliases: Array.isArray(i.aliases) ? i.aliases.slice() : [name, official],
        role: String(i.role || 'bot duo'),
        title: String(i.title || 'ผู้ช่วยสกีนหน้าจอ / Screen Assistant'),
        homes: d.homes || null,
        sara_modal: d.sara_modal || null,
        source: official,
        label: name + ' / ' + official
    };
}

function known(name) {
    const id = identity();
    const v = String(name || '').toLowerCase();
    return [id.name, id.official_name].concat(id.aliases || [])
        .some(x => String(x).toLowerCase() === v);
}

function fromHeader(raw) {
    if (!raw) return null;
    let parsed = null;
    try {
        parsed = JSON.parse(String(raw));
    } catch (_) {
        // A plain name is accepted too: the MCP sends the full object, but an
        // older caller may only send the official name.
        parsed = known(raw) ? { name: String(raw) } : null;
    }
    if (!parsed || typeof parsed !== 'object') return null;
    const claimed = parsed.official_name || parsed.name || parsed.alias || parsed;
    if (!known(String(claimed))) return null;
    const base = identity();
    return {
        official_name: base.official_name,
        name: base.name,
        role: base.role,
        title: base.title,
        aliases: base.aliases,
        via: parsed.via || 'duo-mcp',
        source: base.source,
        label: base.label,
        fused: true
    };
}

function fused() {
    const id = identity();
    return {
        ok: true,
        identity: id,
        sara: {
            name: 'Sara Modal',
            role: 'working surface of duo through portal :80',
            merged_into: id.official_name,
            actor: id.label,
            note: 'Sara reads and writes as Duo. Every learned note, plan and '
                + 'task carries the Duo identity; the owner rules stay the same.'
        },
        homes: id.homes,
        actions: (id.sara_modal && id.sara_modal.actions) || [],
        note: 'Genuine fusion: one identity, one memory home, one owner.'
    };
}

function sourceFor(caller, fallback) {
    if (caller && caller.source) return String(caller.source).slice(0, 200);
    return fallback || identity().source;
}

/* The model that owns the work. Credit names the model that did it, not only the
   identity it ran under: on 2026-12-05 the owner made mimo the owner's model, and a
   record that says only "photal / duo-infinity" cannot answer "which model wrote
   this". The fused identity stays in duo_identity, so nothing that reads the
   identity is lost. */
const OWNER_MODEL = 'mimo';

function creditFor(caller, extra) {
    const id = caller && caller.fused ? caller : null;
    return Object.assign({
        actor: OWNER_MODEL + ' / ' + (id ? id.official_name : 'sara-modal'),
        duo_identity: id ? id.official_name : null,
        identity_fused: !!(id && id.fused),
        model: OWNER_MODEL
    }, extra || {});
}

module.exports = {
    identity, fromHeader, fused, sourceFor, creditFor,
    label: () => identity().label,
    source: () => identity().source
};
