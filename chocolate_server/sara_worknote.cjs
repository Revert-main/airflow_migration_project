'use strict';

/* One guarded work note per Sara state-changing operation per UTC+7 shift.
   The note text is a fixed literal: no request body, question, path, value,
   URL or command is copied into the ledger. A note failure never changes the
   route response, so this module is safe to call after res.json as well. */

const { appendNote, shiftOf } = require('./truth/index.cjs');

const TEXTS = Object.freeze({
    learn: 'Sara learned one new note through the guarded save route.',
    write: 'Sara saved one authored file through the guarded save route.',
    plan: 'Sara wrote one plan entry through the guarded save route.',
    forge: 'Sara forged one page from a fixed template through the guarded save route.',
    settings: 'Sara updated one fixed settings key through the guarded save route.',
    'task-add': 'Sara added one workbench task through the guarded save route.',
    'task-done': 'Sara completed one workbench task through the guarded save route.',
    'task-edit': 'Sara edited one workbench task through the guarded save route.',
    capability: 'Sara recorded one new capability through the guarded save route.',
});

const seen = new Set();
let seenBucket = '';

function note(op) {
    try {
        const text = Object.prototype.hasOwnProperty.call(TEXTS, op) ? TEXTS[op] : null;
        if (!text) return false;
        const bucket = shiftOf(Date.now());
        const key = bucket.date + '|' + bucket.shift + '|' + op;
        if (key !== seenBucket) {
            seenBucket = key;
            seen.clear();
        }
        if (seen.has(key)) return false;
        seen.add(key);
        if (seen.size > 16) seen.clear();
        appendNote(bucket.date, bucket.shift, 'work', text, {
            source: 'sara',
            actor: 'sara-modal',
            agent: 'sara',
            meta: { op }
        });
        return true;
    } catch (_) {
        return false;
    }
}

module.exports = { note, ops: () => Object.keys(TEXTS) };
