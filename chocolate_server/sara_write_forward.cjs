'use strict';

/* What POST /api/sara/write hands to POST /api/workfiles/save.
 *
 * This exists as its own file because of a bug that was invisible from every
 * direction except the bytes on disk. The route decoded content_b64 into a
 * Buffer, set `content = ''` so the "content required" check would pass, and
 * then built the forwarded body as `{ path, content, via }` -- the Buffer was
 * never in it. The save route received a legal empty string, wrote zero bytes,
 * and answered ok:true. A caller sending binary through Sara's write surface
 * therefore got a silent empty file: no error, no 400, nothing in a log.
 *
 * The rule that fixes it: content_b64 must travel AS content_b64, because the
 * save route decodes it itself and derives the real byte length from the
 * Buffer (`Buffer.byteLength('')` is 0, so an empty string cannot carry binary
 * by any route). Text keeps precedence over base64 exactly as before, so a
 * caller that sends both still gets the text.
 *
 * Kept free of fetch, PORT and req so it can be required and asserted without
 * starting the portal. */
const FORWARDED_KEYS = ['create', 'base_mtime', 'force', 'encoding'];

function buildForward(b) {
    b = b || {};
    const p = String(b.path || '').trim();
    const hasText = typeof b.content === 'string';
    const hasB64 = typeof b.content_b64 === 'string' && b.content_b64.length > 0;

    if (!p || (!hasText && !hasB64)) {
        return { ok: false, status: 400, error: 'path and content required' };
    }

    const body = { path: p, via: 'sara-modal' };
    if (hasText) body.content = b.content;
    else body.content_b64 = b.content_b64;

    for (const key of FORWARDED_KEYS) {
        if (b[key] !== undefined) body[key] = b[key];
    }
    return { ok: true, status: 200, body: body };
}

module.exports = { buildForward, FORWARDED_KEYS };
