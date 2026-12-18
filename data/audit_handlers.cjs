'use strict';
/* Read-only audit of the SERVED page: every event handler the HTML can call,
   every function the served scripts define, and the gap between the two. */
const http = require('http');
const fs = require('fs');
const path = require('path');

function get(url, timeout) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeout || 20000 }, (r) => {
      let b = '';
      r.setEncoding('utf8');
      r.on('data', (d) => { b += d; });
      r.on('end', () => resolve({ status: r.statusCode, body: b }));
    });
    req.on('timeout', () => { try { req.destroy(); } catch (e) {} resolve({ status: 0, body: '' }); });
    req.on('error', (e) => resolve({ status: 0, body: '', error: String(e && e.message || e) }));
  });
}

(async () => {
  const base = 'http://127.0.0.1';
  const page = await get(base + '/assistant/chat?audit=' + Date.now());
  fs.writeFileSync(path.join(__dirname, 'served_assistant_chat.html'), page.body);
  const html = page.body;

  const inline = [];
  const inlineRe = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = inlineRe.exec(html))) inline.push(m[1]);
  const srcs = [];
  const srcRe = /<script[^>]*\bsrc\s*=["']([^"']+)["'][^>]*>/gi;
  while ((m = srcRe.exec(html))) {
    const s = m[1];
    if (srcs.indexOf(s) === -1) srcs.push(s);
  }

  const external = [];
  for (const src of srcs) {
    const url = src.charAt(0) === '/' ? base + src : base + '/' + src;
    const r = await get(url);
    external.push({ src, status: r.status, len: r.body.length, body: r.body });
  }

  const allCode = inline.concat(external.map((e) => e.body)).join('\n');
  const eventAttrs = /on(?:click|change|input|submit|keydown|keyup|focus|blur|mouseover|mouseout|dblclick|contextmenu)\s*=\s*(["'])([\s\S]*?)\1/gi;
  const handlers = new Map();
  while ((m = eventAttrs.exec(html))) {
    const code = m[2];
    const fnRe = /\b([A-Za-z_$][\w$]*)\s*\(/g;
    let f;
    while ((f = fnRe.exec(code))) {
      const name = f[1];
      if (/^(if|for|while|switch|return|typeof|new|catch|function|await|this|alert|confirm|parseInt|parseFloat|String|Number|Boolean|Object|Array|JSON|Math|Promise|setTimeout|setInterval|event)$/.test(name)) continue;
      if (!handlers.has(name)) handlers.set(name, { count: 0, samples: [] });
      const h = handlers.get(name);
      h.count++;
      if (h.samples.length < 2) h.samples.push(code.trim().slice(0, 110));
    }
  }

  const defined = new Set();
  const defRe = /(?:^|[^\w$])(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g;
  while ((m = defRe.exec(allCode))) defined.add(m[1]);
  const assignRe = /(?:^|[^\w$.])(?:window\.|globalThis\.)?([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g;
  while ((m = assignRe.exec(allCode))) defined.add(m[1]);
  const constRe = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g;
  while ((m = constRe.exec(allCode))) defined.add(m[1]);

  const missing = [];
  for (const [name, info] of handlers) {
    if (!defined.has(name)) missing.push({ name, count: info.count, samples: info.samples });
  }

  const buttons = [];
  const btnRe = /<(button|a|input|select)\b([^>]*)>/gi;
  while ((m = btnRe.exec(html))) {
    const tag = m[1];
    const attrs = m[2];
    const id = (attrs.match(/\bid\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
    const onclick = (attrs.match(/\bonclick\s*=\s*(["'])([\s\S]*?)\1/i) || [])[2] || '';
    const label = (attrs.match(/\btitle\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
    if (tag === 'button' || tag === 'a' || /\btype\s*=\s*["'](?:button|submit)["']/i.test(attrs)) {
      buttons.push({ tag, id, onclick: onclick.trim(), label });
    }
  }
  const inert = buttons.filter((b) => !b.onclick);

  console.log(JSON.stringify({
    pageStatus: page.status,
    htmlLength: html.length,
    inlineScripts: inline.length,
    externalScripts: srcs.length,
    externalFailures: external.filter((e) => e.status !== 200),
    handlerNames: handlers.size,
    definedFunctions: defined.size,
    missingHandlers: missing,
    buttonCount: buttons.length,
    inertButtons: inert,
    saved: path.join(__dirname, 'served_assistant_chat.html')
  }, null, 2));
})();

// time: real 2026-12-16T04:04:04.475Z  |  warped 2026-12-16T04:04:25.760Z (+00:00:13.069)  |  5.0x  |  saved 13.069s  |  real 00:00:06.535  |  modelled 00:00:19.604  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
