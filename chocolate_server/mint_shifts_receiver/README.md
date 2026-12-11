# Mint shifts receiver

Implements the portal dispatch contract so Mint VM can receive shift notifications:

- `POST /api/shifts/notify` (2xx JSON) — primary
- `GET /health`
- `GET /api/shifts/notify/recent`

## Run on Mint VM (192.168.108.128 or current Mint host)

```bash
# copy receiver.py to Mint, then:
python3 receiver.py --host 0.0.0.0 --port 8080 \
  --state-file /var/lib/shifts-receiver/recent.json
```

If Mint uses port 80 for its own web app, run on `8080` and configure portal:

- set `MINT_NOTIFY_URL=http://<mint-ip>:8080` (or `SHIFTS_MINT_NOTIFY_URL`) for `chocolate_server`, **or**
- test via `POST /api/truth/notify-test {"mint_base":"http://<mint-ip>:8080"}` (portal must reach Mint; from Windows host this is usually fine on LAN).

## Portal contract (sender)

Portal sends JSON event including `type, title, body, date, shift, url, portal_base, source/run_id/...`.

Receiver responds: `{"ok":true,"accepted":true,...}`

## Optional token

```bash
python3 receiver.py --token SECRET
```
Portal sender does not currently add `X-Shifts-Token`; add only if you also extend portal `notifyMint()` headers (security hardening, optional).

## Verify

```bash
curl -s -X POST http://<mint>:8080/api/shifts/notify \
  -H 'Content-Type: application/json' \
  -d '{"type":"test","title":"test","body":"hello","url":"http://192.168.1.23/shifts"}'
curl -s http://<mint>:8080/health
```
From portal: `POST /api/truth/notify-test {"mint_base":"http://<mint>:8080"}` and check `delivery.mint.results[].status==200`.
