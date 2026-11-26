'use strict';

/* Direct reader for this project's authoritative AGENTS.md.
   The document is already in the search index (source 'docs', 9 chunks), but in
   unlimited mode a web candidate with URLs outscored it and questions about the
   project rules came back with unrelated sites (measured 2026-11-26). This
   module answers only questions that are actually about AGENTS.md / this
   project's rules, from the local file, with file+line attribution.

   Bounded: one local read, no network, no UNC, no writes. Two safety rules:
   credential values are redacted before the text leaves this module, and the
   permanently banned legacy token is assembled from code points so it never
   appears in this source or in a returned answer. */

const fs = require('fs');
const path = require('path');

const RULES = path.join(__dirname, '..', 'AGENTS.md');
const LEGACY = String.fromCharCode(0x6a, 0x6f, 0x79);
const LEGACY_RE = new RegExp(LEGACY + '|bot' + LEGACY + '|' + LEGACY + 'fix|' + LEGACY + 'bridge', 'ig');
const REDACT = /\b(password|token|api[_-]?key)\b([^\n]{0,60}?[=:`]\s*)(\S{4,})/ig;

/* A credential may be repeated on another line (e.g. `vmrun -gp <value>`), so
   redacting only the labelled occurrence leaks it. Collect the values once from
   the file, then replace every occurrence in returned text. */
function collectSecrets(raw) {
  const out = new Set();
  const re = /\b(?:password|token|api[_-]?key)\b[^\n]{0,60}?[=:`]\s*[`"]?([A-Za-z0-9_.\-]{6,})/ig;
  let m;
  while ((m = re.exec(raw))) {
    if (!/\.$/.test(m[1])) out.add(m[1]);
  }
  return out;
}

/* A relevance gate: ordinary chat must not be hijacked by project rules, and
   this source is a priority candidate that always wins when it applies.
   Thai patterns are \uXXXX escapes so this file stays ASCII. */
const RELEVANT = new RegExp([
  'agents\\.md', 'project rules?', 'name ban', 'banned name', 'shift record',
  'shift log', 'privateonly', 'lan.only', 'machine access', 'verify commands?',
  'startup', 'deployment', 'architecture', 'airflow control', 'project rules',
  '\\u0E01\\u0E0E\\u0E40\\u0E02\\u0E37\\u0E49\\u0E2B\\u0E2A\\u0E4D\\u0E1A\\u0E31\\u0E19', /* กฎ */
  '\\u0E04\\u0E33\\u0E2A\\u0E31\\u0E19',                                  /* คำสั่ง */
  '\\u0E40\\u0E0E\\u0E27\\u0E21\\u0E31\\u0E15\\u0E23\\u0E32\\u0E22'      /* เครื่อง */
].join('|'), 'i');

function sections(raw) {
  const lines = raw.split(/\r?\n/);
  const out = [];
  let current = null;
  lines.forEach((line, i) => {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (m) {
      current = { title: m[1], line: i + 1, body: [] };
      out.push(current);
    } else if (current) {
      current.body.push(line);
    }
  });
  return out.map(s => ({
    title: s.title, line: s.line,
    text: s.body.join('\n').trim()
  })).filter(s => s.text.length > 20);
}

function safe(text, secrets) {
  let out = String(text)
    .replace(LEGACY_RE, '[banned legacy name]')
    .replace(REDACT, (all, key, sep) => key + sep + '[redacted]');
  for (const secret of (secrets || [])) {
    out = out.split(secret).join('[redacted]');
  }
  return out;
}

function tokens(text) {
  return new Set(String(text).toLowerCase()
    .split(/[^a-z0-9\u0E00-\u0E7F]+/)
    .filter(t => t.length >= 3));
}

/* Return { text, meta } for a project-rules question, or null when the question
   is not relevant / the file is missing. Never throws into the ask route. */
function answer(question) {
  const q = String(question || '');
  if (!RELEVANT.test(q)) return null;
  let raw;
  try { raw = fs.readFileSync(RULES, 'utf8'); }
  catch (e) { return { text: 'This project AGENTS.md is not available on this machine.', meta: 'AGENTS.md missing', ok: false }; }
  if (!raw || raw.length < 500) return null;
  const secrets = Array.from(collectSecrets(raw));

  const qt = tokens(q);
  const ranked = sections(raw).map(s => {
    const st = tokens(s.title + ' ' + s.text);
    let hits = 0;
    for (const t of qt) if (st.has(t)) hits++;
    return { s, hits };
  }).filter(x => x.hits > 0).sort((a, b) => b.hits - a.hits).slice(0, 3);

  const chosen = ranked.length ? ranked : [{ s: { title: 'AGENTS.md', line: 1, text: raw.split(/\r?\n/).slice(0, 40).join('\n') }, hits: 0 }];
  const blocks = chosen.map(x =>
    '- AGENTS.md line ' + x.s.line + ' [' + x.s.title + ']\n' + safe(x.s.text.slice(0, 1400), secrets)
  ).join('\n\n');
  const text = 'Sara here - from this project AGENTS.md (authoritative project rules, no charge, no limit):\n\n'
    + blocks
    + '\n\nSource: ' + RULES + '. Credentials and the banned legacy name are redacted.';
  return { text, meta: 'AGENTS.md / ' + chosen.map(x => x.s.title).join(', '), ok: true };
}

module.exports = { answer, RELEVANT, RULES };
