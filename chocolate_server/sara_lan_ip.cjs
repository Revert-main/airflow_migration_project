'use strict';

/* Sara's live answer for "what is this machine's IP / LAN link". The knowledge
   index still contains the old static 192.168.1.10 from AGENTS.md; answering
   from it produced a link to a foreign device when DHCP moved the host. This
   module reads the operating-system default route at question time through
   data/lan_ip.cjs, so the answer follows the machine as it is now.

   Relevance-gated: an unrelated question must not be hijacked. Thai patterns
   are \uXXXX escapes so this source stays ASCII. */

const lan = require('../data/lan_ip.cjs');

const RELEVANT = new RegExp([
  '\\bip\\s*(address)?\\b', 'lan address', 'host address', 'default route',
  'gateway', 'this machine.{0,20}address', 'link.{0,12}ip',
  '\\u0E44\\u0E2A\\u0E04\\u0E23\\u0E30\\u0E0A\\u0E31\\u0E15\\u0E34\\u0E49', /* โฮสต์ */
  '\\u0E27\\u0E31\\u0E48\\u0E19\\u0E40\\u0E2A\\u0E37\\u0E49',

  '\\u0E44\\u0E2A\\u0E04\\u0E23\\u0E30',                                 /* โฮสต์ */
  '\\u0E49\\u0E32\\u0E07\\u0E01\\u0E04',                                 /* machine */
  '\\u0E42\\u0E1B\\u0E23\\u0E30\\u0E14\\u0E31\\u0E27',                   /* อัปเดต */
  '\\u0E40\\u0E25\\u0E34\\u0E49\\u0E21\\u0E31\\u0E15\\u0E23\\u0E32\\u0E22' /* เว็บลิงก์ */
].join('|'), 'i');

function answer(question) {
  if (!RELEVANT.test(String(question || ''))) return null;
  const v = lan.refresh();
  if (!v) return { text: 'The current LAN address could not be measured on this host.', meta: 'lan_ip unavailable', ok: false };
  const text = 'Sara here - measured from this machine right now (no charge, no limit):\n'
    + '- LAN IP: ' + v.ip + '\n'
    + '- Interface: ' + v.interface + ' (index ' + v.interfaceIndex + ')\n'
    + '- Default gateway: ' + v.gateway + '\n'
    + '- Measured at: ' + v.measuredAt + '\n'
    + '- Portal link for another device on the LAN: http://' + v.ip + '/\n\n'
    + 'Note: docs that say 192.168.1.10 are stale; this value comes from the default route at answer time.\n'
    + 'Source: data/lan_ip.cjs (live measurement, no UNC, no secrets).';
  return { text, meta: 'live default route / ' + v.interface, ok: true };
}

module.exports = { answer, RELEVANT };
