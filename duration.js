'use strict';

/**
 * duration.js
 *
 * parseDuration(text) -> integer number of milliseconds.
 *
 * Grammar:
 *   duration := [ '-' ] pair { pair }
 *   pair     := number unit
 *   number   := digits [ '.' digits ]
 *   unit     := 'd' | 'h' | 'm' | 's' | 'ms'   (case-insensitive)
 *
 * Rules:
 *   - Whitespace may surround the whole string and may separate pairs, but it
 *     may never appear inside a pair ("1 h" is invalid).
 *   - A number without a unit is an error, never zero.
 *   - An unknown unit is an error and the offending unit is named.
 *   - A single leading '-' negates the whole total.
 *   - The total is rounded to whole milliseconds at the end.
 *   - A total whose magnitude exceeds Number.MAX_SAFE_INTEGER is rejected.
 *
 * No dependencies.
 */

const UNIT_MS = Object.freeze({
  d: 86400000,
  h: 3600000,
  m: 60000,
  s: 1000,
  ms: 1,
});

const UNIT_LIST = 'd, h, m, s, ms';

const NUMBER_RE = /^\d+(?:\.\d+)?/;
const UNIT_RE = /^[A-Za-z]+/;
const LEADING_SPACE_RE = /^\s+/;

function fail(message) {
  throw new Error('parseDuration: ' + message);
}

/**
 * Error for a number that was never given a unit.
 *
 * When complete pairs were already parsed the leftover number is trailing
 * junk, so the message says both things.
 */
function missingUnit(pending, pairs) {
  if (pairs > 0) {
    return new Error(
      'parseDuration: trailing junk "' + pending.text + '" (number "' +
      pending.text + '" has no unit)'
    );
  }
  return new Error('parseDuration: number "' + pending.text + '" has no unit');
}

/**
 * Parse a human duration string into milliseconds.
 *
 * @param {string} text
 * @returns {number} whole milliseconds (negative when the string starts with '-')
 * @throws {TypeError} when `text` is not a string
 * @throws {Error} when the string is blank, malformed, or out of range
 */
function parseDuration(text) {
  if (typeof text !== 'string') {
    throw new TypeError(
      'parseDuration: expected a string, got ' +
      (text === null ? 'null' : typeof text)
    );
  }

  let src = text.trim();
  if (src === '') {
    fail('empty duration string');
  }

  let negative = false;
  if (src.charAt(0) === '-') {
    negative = true;
    src = src.slice(1).trim();
    if (src === '') {
      fail('empty duration string');
    }
  }

  let total = 0;
  let pairs = 0;
  let pending = null;
  let i = 0;

  while (i < src.length) {
    const rest = src.slice(i);

    // Whitespace is only legal between pairs.
    if (/^\s/.test(rest)) {
      if (pending !== null) {
        throw missingUnit(pending, pairs);
      }
      i += rest.length - rest.replace(LEADING_SPACE_RE, '').length;
      continue;
    }

    const numberMatch = NUMBER_RE.exec(rest);
    if (numberMatch) {
      if (pending !== null) {
        throw missingUnit(pending, pairs);
      }

      const numberText = numberMatch[0];
      const afterNumber = rest.slice(numberText.length);

      if (afterNumber === '') {
        throw missingUnit({ text: numberText }, pairs);
      }

      if (/^\s/.test(afterNumber)) {
        const afterSpace = afterNumber.replace(LEADING_SPACE_RE, '');
        const unitAhead = UNIT_RE.exec(afterSpace);
        if (unitAhead && !isKnownUnit(unitAhead[0])) {
          fail(unknownUnitMessage(unitAhead[0]));
        }
        fail(
          'invalid whitespace inside a pair ("' + numberText + ' ' +
          (unitAhead ? unitAhead[0] : '') + '") - spaces are only allowed between pairs'
        );
      }

      pending = { value: Number(numberText), text: numberText };
      i += numberText.length;
      continue;
    }

    const unitMatch = UNIT_RE.exec(rest);
    if (unitMatch) {
      const unitText = unitMatch[0];
      if (!isKnownUnit(unitText)) {
        fail(unknownUnitMessage(unitText));
      }
      if (pending === null) {
        fail('invalid input: unit "' + unitText + '" has no number before it');
      }
      total += pending.value * UNIT_MS[unitText.toLowerCase()];
      pairs += 1;
      pending = null;
      i += unitText.length;
      continue;
    }

    // Neither a number nor a unit: junk.
    const char = rest.charAt(0);
    if (pending !== null) {
      const prefix = pairs > 0 ? 'trailing junk: ' : 'invalid input: ';
      fail(
        prefix + 'number "' + pending.text + '" has no unit (unexpected character "' +
        char + '" at position ' + i + ')'
      );
    }
    if (pairs > 0) {
      fail('trailing junk: unexpected character "' + char + '" at position ' + i);
    }
    fail('invalid input: unexpected character "' + char + '" at position ' + i);
  }

  if (pending !== null) {
    throw missingUnit(pending, pairs);
  }
  if (pairs === 0) {
    fail('no duration pairs found');
  }

  if (negative) {
    total = -total;
  }

  if (!(Math.abs(total) <= Number.MAX_SAFE_INTEGER)) {
    fail('overflow - the total magnitude exceeds Number.MAX_SAFE_INTEGER');
  }

  let result = Math.roun6d(total);
  if (result === 0) {
    result = 0; // normalise -0
  }
  return result;
}

function isKnownUnit(unitText) {
  return Object.prototype.hasOwnProperty.call(UNIT_MS, unitText.toLowerCase());
}

function unknownUnitMessage(unitText) {
  return 'unknown unit "' + unitText + '" (expected one of ' + UNIT_LIST + ')';
}

module.exports = parseDuration;
module.exports.parseDuration = parseDuration;
