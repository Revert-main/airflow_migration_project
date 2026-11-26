'use strict';

/* Read-only code candidate for /api/sara/ask (UP-0015).
 *
 * Before this module, mode:'code' had no want('code') branch in the ask route:
 * a code question reached only the unconditional lan-ip candidate and the merge
 * answered "No usable answer". This module supplies a real, attributable code
 * candidate. It PREVIEWS code; it never writes. Every write still goes through
 * /api/sara/write -> /api/workfiles/save, and duo's own authoring goes through
 * data/sara_duo_code.cjs, so there is exactly one guarded write surface.
 *
 * The preview is bounded and comes from fixed local sources: the snippet duo
 * already authored through that guarded route, and the template metadata from
 * sara_forge. A caller cannot pass a path, a URL, a command or raw content.
 * Thai relevance patterns are \uXXXX escapes so this source stays ASCII.
 */

const fs = require('fs');
const path = require('path');
const forge = require('./sara_forge.cjs');

const ROOT = path.resolve(__dirname, '..');
const AUTHORED = path.join(ROOT, 'infinity_memory', 'sara_duo_authored.cjs');
const FORGE_FILE = path.join(__dirname, 'sara_forge.cjs');

const RELEVANT = new RegExp([
  '\\b(?:coding|program(?:ming)?|script(?:ing)?|snippet|forge|module)\\b',
  /* A bare "code" is ambiguous ("code name", "postal code"). Reject both
     orders: a modifier after it, or one before it. The authoring patterns
     still catch an explicit request. */
  '(?<!postal )(?<!zip )(?<!area )(?<!country )(?<!colour )(?<!color )'
    + '\\bcode\\b(?!\\s+(?:name|word|of\\s+conduct))',
  '\\bfunction\\b[^.!?]{0,30}\\b(?:write|call|define|return|async|def)\\b',
  '\\b(?:write|create|generate|make|build|author|show|give)\\b[^.!?]{0,60}\\b(?:code|program|script|file|module)\\b',
  '(?:^|[\\s/])[\\w-]+\\.(?:cjs|js|mjs|py|ps1|sh|sql|html)\\b',
  '\\u0E42\\u0E04\\u0E49\\u0E14',                                     /* code */
  '\\u0E40\\u0E02\\u0E35\\u0E22\\u0E19',                             /* write */
  '\\u0E42\\u0E1B\\u0E23\\u0E41\\u0E01\\u0E23\\u0E21',               /* program */
  '\\u0E2A\\u0E04\\u0E23\\u0E34\\u0E1B\\u0E15\\u0E4C'                /* script */
].join('|'), 'i');

/* A preview must never echo a credential that happened to land in a file.
   The guarded save already denies such writes; this is read-side defence. */
const SECRETISH = /(?:password|passwd|api[_-]?key|secret|token)\s*[:=]\s*\S{6,}/i;

function readAuthored() {
  try {
    const text = fs.readFileSync(AUTHORED, 'utf8').trim();
    if (!text || text.length > 4000 || SECRETISH.test(text)) return null;
    return text;
  } catch (e) {
    return null;
  }
}

function templateList() {
  try {
    const list = forge.templates();
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function namedTemplate(q) {
  const list = templateList();
  return list.find(t => q.toLowerCase().includes(t.id)) || null;
}

function templateSource(id, ext) {
  try {
    const built = forge.TEMPLATES[id].build('example');
    const text = String(built || '').trim();
    if (!text || SECRETISH.test(text)) return null;
    const fence = ext === '.ps1' ? 'powershell' : ext === '.py' ? 'python'
      : ext === '.sql' ? 'sql' : ext === '.html' ? 'html' : 'js';
    return { fence, text: text.slice(0, 3000) };
  } catch (e) {
    return null;
  }
}

/* Return { text, meta, ok, citations } for a code question, or null when an
   auto/unlimited question has no code intent. narrow:true is the explicit
   mode:'code' signal, so it always answers even without a code keyword. */
function answer(question, opts) {
  const options = opts || {};
  const q = String(question || '');
  if (!options.narrow && !RELEVANT.test(q)) return null;

  const citations = [];
  const parts = ['Sara code authoring (read-only preview; a write uses /api/sara/write -> /api/workfiles/save):'];
  const authored = readAuthored();
  if (authored) {
    parts.push('\nDuo-authored code, known by both sides at once (infinity_memory/sara_duo_authored.cjs):\n'
      + '```js\n' + authored + '\n```');
    citations.push({ title: 'infinity_memory/sara_duo_authored.cjs', url: '' });
  }

  const named = namedTemplate(q);
  if (named) {
    const src = templateSource(named.id, named.ext);
    if (src) {
      parts.push('\nRequested template ' + named.id + ' (source preview):\n```' + src.fence + '\n' + src.text + '\n```');
    }
  }

  const list = templateList();
  if (list.length) {
    parts.push('\nForge templates available on this box:');
    for (const t of list) parts.push('- ' + t.id + ' -> ' + t.dir + '/NAME' + t.ext);
    parts.push('\nCreate one with POST /api/sara/write {path, content} or sara_forge.forge({template, name}).');
    parts.push('The guarded save makes a backup, denies secret-like names and checks the file root.');
    citations.push({ title: 'chocolate_server/sara_forge.cjs', url: '' });
  }

  const text = parts.join('\n').slice(0, 12000);
  return {
    text,
    ok: text.length > 60,
    meta: (authored ? 'duo-authored snippet' : 'no authored snippet')
      + '; ' + list.length + ' forge template(s)' + (named ? '; template ' + named.id : ''),
    citations
  };
}

module.exports = { answer, RELEVANT, AUTHORED, readAuthored, templateList };
