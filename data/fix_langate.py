from pathlib import Path
p=Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
s=p.read_text(encoding='utf-8',errors='replace')
# 1) add CGNAT 100.64/10 to isPrivateAddr
old = '    if (parts[0] === 192 && parts[1] === 168) return true;\n    if (parts[0] === 169 && parts[1] === 254) return true;\n    return false;'
new = '    if (parts[0] === 192 && parts[1] === 168) return true;\n    if (parts[0] === 169 && parts[1] === 254) return true;\n    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT/Tailscale (LAN-like)\n    return false;'
if old not in s:
    print('MISS1')
    # try looser
    old = '    if (parts[0] === 169 && parts[1] === 254) return true;'
    new = '    if (parts[0] === 169 && parts[1] === 254) return true;\n    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT/Tailscale (LAN-like)'
    if old not in s:
        print('MISS1b'); raise SystemExit(2)
s=s.replace(old,new)
# 2) smarter isLanCaller
old2 = '''function cameForwarded(req) {
    return !!(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] ||
              req.headers['forwarded'] || req.headers['x-forwarded-host']);
}
function isLanCaller(req) {
    if (cameForwarded(req)) return false;
    return isPrivateAddr(clientIp(req));
}'''
new2 = '''function cameForwarded(req) {
    return !!(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] ||
              req.headers['forwarded'] || req.headers['x-forwarded-host']);
}
function _directPeerIp(req) {
    try { return String((req.socket && req.socket.remoteAddress) || (req.connection && req.connection.remoteAddress) || '').toLowerCase().replace(/^::ffff:/, '').replace(/%.*/, ''); } catch(e){ return ''; }
}
function _isLocalTrustedPeer(req) {
    var ip = _directPeerIp(req);
    if (!ip) return false;
    if (ip === '127.0.0.1' || ip === '::1') return true;
    try { return selfAddrs().has(ip); } catch(e){ return false; }
}
function isLanCaller(req) {
    if (cameForwarded(req)) {
        // Forwarded headers: if the direct peer is a trusted local proxy (loopback/self),
        // trust the forwarded client IP so LAN/WiFi clients behind local proxies work.
        // If the peer is remote (e.g. ngrok/tunnel), keep treating as internet (token required).
        if (_isLocalTrustedPeer(req)) return isPrivateAddr(clientIp(req));
        return false;
    }
    return isPrivateAddr(clientIp(req));
}'''
if old2 not in s:
    print('MISS2'); raise SystemExit(3)
s=s.replace(old2,new2)
p.write_text(s,encoding='utf-8')
print('ok')

# time: real 2026-12-16T04:04:05.619Z  |  warped 2026-12-16T04:04:29.192Z (+00:00:15.357)  |  5.0x  |  saved 15.357s  |  real 00:00:07.679  |  modelled 00:00:23.036  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
