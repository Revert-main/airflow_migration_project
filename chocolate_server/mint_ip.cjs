'use strict';

/* mint_ip -- read Mint-2's CURRENT IP out of the VMware DHCP lease file.
 *
 * The guest's address has moved twice: 192.168.108.128 (old NAT) ->
 * 192.168.196.128 (VMnet8 restored) -> 192.168.196.130 (plain DHCP drift on
 * the 2026-12-24 reboot). VMware's vmnetdhcp refuses host reservations
 * (measured: "Configuration file errors encountered -- exiting"), so the
 * address cannot be pinned there, and every hardcoded 196.128 in the portal
 * went stale the moment the guest rebooted. The lease file is the one place
 * that always names the real address: the block carrying the guest's MAC.
 * 30s cache so a probe loop does not re-read the file per request. */

const fs = require('fs');

const LEASES = 'C:\\ProgramData\\VMware\\vmnetdhcp.leases';
const MAC = '00:0c:29:6a:1e:fb';           // Mint-2.vmx ethernet0.generatedAddress
const HOSTNAME = 'mint-virtual-machine';    // client-hostname in the lease
const TTL_MS = 30000;

let cache = { at: 0, ip: null };

function leaseIp() {
    if (Date.now() - cache.at < TTL_MS) return cache.ip;
    let ip = null;
    try {
        const text = fs.readFileSync(LEASES, 'utf8');
        /* The last matching block wins: a renewal appends a newer lease after
           the older one, so walking backwards finds the address in force now. */
        const blocks = text.split(/^lease /m);
        for (let i = blocks.length - 1; i >= 1 && !ip; i--) {
            const b = blocks[i];
            if (b.indexOf(MAC) < 0 && b.indexOf(HOSTNAME) < 0) continue;
            const m = b.match(/^(\d{1,3}(?:\.\d{1,3}){3}) \{/);
            if (m) ip = m[1];
        }
    } catch (_) { /* unreadable: keep the last known value */ }
    cache = { at: Date.now(), ip: ip };
    return ip;
}

module.exports = { leaseIp, MAC, HOSTNAME, LEASES };
