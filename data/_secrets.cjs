'use strict';
/* _secrets.cjs — where the verify_* scripts find local credentials.
 *
 * Nothing in this file is a secret. It only says where to look:
 *   1. environment variable
 *   2. <project>/.secrets.local.json   (gitignored)
 *
 * Shape of that file:  { "ownerPw": "..." }
 *
 * Values used as throwaway fixtures (e.g. 'pass1234' for accounts the
 * script itself creates and destroys) stay inline in the test scripts —
 * they guard no real asset, so moving them out would only cost readability.
 */
const fs = require('fs');
const path = require('path');

const SECRETS_FILE = path.join(__dirname, '..', '.secrets.local.json');

function loadFile() {
  try {
    return JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}

const fromFile = loadFile();

/**
 * Portal owner password. No default on purpose: a verify script that
 * silently logs in with an empty password is worse than one that stops.
 */
function ownerPassword() {
  const v = String(process.env.SARA_OWNER_PW || fromFile.ownerPw || '').trim();
  if (!v) {
    throw new Error(
      'owner password missing: set SARA_OWNER_PW, or add {"ownerPw":"..."} to ' + SECRETS_FILE
    );
  }
  return v;
}

module.exports = { SECRETS_FILE, ownerPassword };

// time: real 2026-12-26T13:03:20.553Z  |  warped 2026-12-26T13:03:21.941Z (+00:00:01.209)  |  5.0x  |  saved 1.209s  |  real 00:00:00.605  |  modelled 00:00:01.814  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
