# Log hub: measurement kit M11 (M11, M12)

Nothing here is Log hub code. A driver for two of the plan's step-1 measurements (docs/log-hub/measurements.md):
WebSocket (`ws://`, `wss://`) and `fetch()` from a page on a public https origin to loopback, a LAN address, a name that
resolves to a LAN address, Tailscale, and a Cloudflare quick tunnel. Results: [docs/log-hub/notes-M11.md](../../../../../docs/log-hub/notes-M11.md).

Node built-ins and `openssl` (Git for Windows ships one) only. Ports: the echo server `8811` (http, ws) and `8812`
(https, wss) on **every address** of this PC (`0.0.0.0`), Edge/Chrome control port `8813`, Firefox `8815`. Browser start
and CDP from `../m1/browsers.mjs`, UI Automation from `../m10/lib.mjs`; Firefox has its own small BiDi start here because
its session must accept the self-signed certificate (`acceptInsecureCerts`). Edge and Chrome run with
`--ignore-certificate-errors --lang=en-US` (Edge also with `m1`'s guard: `--disable-sync --disable-features=msImplicitSignin,...`).

**Real windows appear on the screen**: headed browsers with throwaway profiles under the system temp folder (`m1-*`),
closed and removed after each case or mode, also on a failure. A killed driver leaves them (close the windows, delete
`%TEMP%\m1-*` and `%TEMP%\lh-m11-cert-*`), and with `--tailscale 1` also a `tailscale serve` (run `tailscale serve reset`).

## Command

```
node run.mjs [--browsers edge,chrome,firefox] [--modes default,granted,denied,ui-allow,ui-block,lna-on]
             [--origins example,live] [--cases id,id] [--wait 8000] [--tunnel 1] [--tailscale 1] [--out results/x.json]
```

- **origins**: `example` = `https://example.com/`, `live` = `https://yotasage.github.io/` (neither has a CSP; nothing bypassed).
- **cases** (each with a path of its own, `/c/<run>-<browser>-<case>-<random>`): `ws-`/`wss-` + `loop` (127.0.0.1),
  `localhost`, `lan` (192.168.51.12), `nip` (192-168-51-12.nip.io, public wildcard DNS to the LAN address), `ts-ip`
  (100.91.110.78), `ts-name` (holo.tail1fe6e6.ts.net, MagicDNS, straight to port 8811/8812); `f-loop-http`,
  `f-localhost-http`, `f-loop-https`, `f-lan-http`, `f-lan-https` (fetch); with `--tunnel 1` `wss-tunnel`, `ws-tunnel`
  (a `cloudflared tunnel --url http://127.0.0.1:8811` quick tunnel, stopped at the end of the run); with `--tailscale 1`
  `wss-ts-serve` (`tailscale serve --bg http://127.0.0.1:8811`, tailnet only, `tailscale serve reset` at the end).
- **modes**: `default` (a fresh profile per case, nothing answered), `granted` / `denied` (one profile; Chromium:
  `Browser.grantPermissions` with `localNetworkAccess`, `localNetwork`, `loopbackNetwork`, or `Browser.setPermission`
  denied for `local-network-access`, `local-network`, `loopback-network`; Firefox: BiDi `permissions.setPermission` for
  `local-network`, `loopback-network`; each name's answer is recorded), `ui-allow` / `ui-block` (fresh profile; 2.5 s
  after the request the prompt's Allow / Block button is pressed through UI Automation), `lna-on` (Firefox only:
  `network.lna.enabled`, `network.lna.blocking`, `network.lna.websocket.enabled` set true).

Per case it records: what the page saw within `--wait` ms (`message` = connected and got the server's frame;
`close 1006` with `error`; `throw SecurityError` = refused before any network; `reject TypeError` for fetch;
`pending` = still waiting, which with a prompt on screen means the prompt holds it), what the server saw for the case's
path (or a TLS failure in the case's time window), `navigator.permissions.query` for `local-network-access`,
`local-network`, `loopback-network` before and after, and the new named elements of the browser's window (a prompt reads
"example.com wants to: Access other apps and services on this device" in Chrome).

## Results kept (2026-12-14, trimmed: window evidence cut to the prompt's own lines)

`results/example-<browser>.json` (example.com, default, granted, denied; the Chromium `granted` rows of that run are
removed, see below), `granted-chromium.json` (the granted rerun), `firefox-repeat.json` (Firefox default with TCP
connects logged), `live-default.json` (yotasage.github.io, default), `ui-answer.json` (prompt answered through UI
Automation), `tunnel-tailscale.json` (the quick tunnel and `tailscale serve`, default and denied).

## Known limits

- `Browser.grantPermissions` denies every permission it is not given: granting the names one call at a time leaves only
  the last one granted (the first run did that; the driver now grants them together).
- Pressing the prompt's button through UI Automation is not always taken: in `ui-answer.json` 4 of 24 presses were
  invoked but the permission stayed `prompt` and the request pending, and once the button was not found (automation
  misses, not browser results; every answer took effect in every browser in other cases). `lna-on` was not needed:
  Firefox 162 prompts at its defaults.
- A `tcp` line in a case's server column is any connection without a request on that port within the case's time
  window; one per case was seen, and none in the cases a browser refused before the network.
- Windows Firewall dialogs were not watched (only the browser's own windows are read); none was noticed, and every
  connection here stays on this PC (its own LAN and Tailscale addresses).
