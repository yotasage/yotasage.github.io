# Log hub: notes from M11 and M12 (Local Network Access, mixed content)

Part of the [Log hub plan](plan.md), step 1 ([measurements.md](measurements.md)). Measured 2026-12-14 with the kit
`scripts/harness/log-hub/measure/m11/` (README there; records in its `results/`). Headed **Chrome 158.0.8127.109**,
**Edge 159.0.4402.55** (started with `--disable-sync --disable-features=msImplicitSignin,...`) and **Firefox 162.0**,
throwaway profiles, Windows 11. One clean run per case, browser and mode; the rows that looked odd were run again (noted).

## How it was measured

- **Pages.** The probes ran in a page at `https://example.com/` (every mode) and at the live site
  `https://yotasage.github.io/` (default mode, all three browsers, all 17 direct cases). Neither sends a CSP, and the
  live home page has no meta policy either (read with curl, 2026-12-14), so **no policy was bypassed**. The two origins
  gave the same result in every case.
- **Targets.** A Node echo server of the kit on `0.0.0.0:8811` (http, ws) and `:8812` (https, wss, self-signed
  certificate for the names and addresses below; Chromium ran with `--ignore-certificate-errors`, Firefox's BiDi session
  with `acceptInsecureCerts`, so certificate errors cannot hide a result). Addresses: `127.0.0.1`, `localhost`, the LAN
  address `192.168.51.12`, the name `192-168-51-12.nip.io` (public wildcard DNS that answers with that LAN address), the
  Tailscale address `100.91.110.78` and its MagicDNS name `holo.tail1fe6e6.ts.net` (straight to port 8812), the same
  name through `tailscale serve` (tailnet only, its own certificate, port 443), and a Cloudflare quick tunnel
  (`cloudflared` 2026.10.4, `*.trycloudflare.com`, up for about four minutes, then stopped).
- **Read.** What the page saw within 6–10 s (connected and got the server's frame; `close 1006`; a `SecurityError`
  thrown by the constructor; a rejected fetch; or still **pending**); what the server saw (nothing, a TCP connection
  only, the request); `navigator.permissions.query` for `local-network-access`, `local-network`, `loopback-network`;
  and every named element that appeared in the browser's windows meanwhile (UI Automation): that is how a prompt was
  seen, by its own text.
- **Modes.** `default` (fresh profile per case, nothing answered); `granted` / `denied` set beforehand (Chromium: CDP
  `Browser.grantPermissions` with `localNetworkAccess`, `localNetwork`, `loopbackNetwork` together, or
  `Browser.setPermission` denied for `local-network-access`, `local-network`, `loopback-network`, all accepted; Firefox:
  BiDi `permissions.setPermission` for `local-network`, `loopback-network`, accepted); and the prompt's own Allow or
  Block pressed through UI Automation 1.5–2 s after the request (4 cases per browser).

## What the prompts say

- **Chrome and Edge:** a bubble "example.com wants to: **Access other apps and services on this device**" (loopback)
  or "… **Access other devices on your local network**" (LAN, Tailscale), Allow / Block.
- **Firefox:** a doorhanger "example.com wants to access other apps and services on this device." (loopback) or "…
  access apps and services on devices connected to your local network." (LAN, Tailscale), Allow / Block, and an
  address-bar button "Manage local device access for this site" / "Manage sharing your local network access with this
  site". After a denial the address bar shows "You have blocked local device connections for this website …".

## Results (example.com and the live site alike)

P = a prompt appears and the request waits on it; **ok** = connects, no prompt; MC = refused as mixed content before any
network (Chromium: `SecurityError` from the constructor; Firefox: `close 1006` at once, no prompt, nothing reaches the
server); with the permission granted, every P case connects, with it denied every P case fails (`close 1006` /
`Failed to fetch`, no prompt) unless noted.

| Case (from https) | Chrome 158 | Edge 159 | Firefox 162 |
| --- | --- | --- | --- |
| `ws://127.0.0.1:8811` | P (loopback) | P (loopback) | P (loopback) |
| `ws://localhost:8811` | P (loopback) | P (loopback) | P (loopback) |
| `ws://192.168.51.12:8811` (LAN literal) | P (local) | P (local) | MC (also when granted) |
| `ws://192-168-51-12.nip.io:8811` | MC | MC | MC |
| `ws://100.91.110.78:8811` (Tailscale literal) | P (local) | P (local) | MC (also when granted) |
| `ws://holo.tail1fe6e6.ts.net:8811` | MC | MC | MC |
| `wss://127.0.0.1:8812`, `wss://localhost:8812` | P (loopback) | P (loopback) | P (loopback) |
| `wss://192.168.51.12:8812` | P (local) | P (local) | P (local) |
| `wss://192-168-51-12.nip.io:8812` (name → LAN) | **P (local)** | **P (local)** | **P (local)** |
| `wss://100.91.110.78:8812` | **P (local)** | **P (local)** | **P (local)** |
| `wss://holo.tail1fe6e6.ts.net:8812` (MagicDNS) | **P (local)** | **P (local)** | **P (local)** |
| `wss://holo.tail1fe6e6.ts.net` (`tailscale serve`) | **P (local)** | **P (local)** | **P (local)** |
| `wss://<name>.trycloudflare.com` (quick tunnel) | **ok**, also when denied | **ok**, also when denied | **ok**, also when denied |
| `ws://<name>.trycloudflare.com` | MC | MC | MC |
| fetch `http://127.0.0.1:8811`, `http://localhost:8811` | P (loopback) | P (loopback) | P (loopback) |
| fetch `https://127.0.0.1:8812` | P (loopback) | P (loopback) | P (loopback) |
| fetch `http://192.168.51.12:8811` | P (local) | P (local) | MC (also when granted) |
| fetch `https://192.168.51.12:8812` | P (local) | P (local) | P (local) |

- **Granting only loopback** (the first Chromium run granted one name per call, and CDP denies every name it is not
  given, so only `loopbackNetwork` stayed granted): loopback connected, every LAN and Tailscale case failed with
  `close 1006` / `Failed to fetch` and no prompt. Loopback and local are separate permissions in all three browsers;
  allowing one prompt does not allow the other (after allowing a loopback prompt Chrome reads `loopback-network`
  granted, `local-network` still `prompt`).
- **Answering the prompt** (`ui-answer.json`): Allow connected at once (`message` / `200`), Block failed at once
  (`close 1006` / fetch rejected), and the permission then reads `granted` / `denied`, in all three browsers.
- **Permission names.** Chrome and Edge answer `navigator.permissions.query` for `local-network-access`,
  `local-network` and `loopback-network` (`local-network-access` follows whichever was answered); Firefox answers
  `local-network` and `loopback-network` and rejects `local-network-access`.
- **The TCP connection is made before the answer.** In every P case the server accepted a TCP connection while the
  prompt was open, and nothing more (no TLS handshake, no request) until Allow; Firefox drops that connection and opens
  a new one after Allow (two TCP lines), and for `wss://` to loopback its first connection ended in a TLS reset. So the
  browsers check the connected address, after DNS and connect: that is why names (nip.io, MagicDNS) prompt as their
  addresses do. A page can thus learn that a local port accepts connections without any answer (the timing of a
  pending request), which is the browsers' business, not the Log hub's.
- **Mixed content.** Chromium lets `ws://` and `http://` to an IP literal or `localhost` through to the LNA prompt
  (loopback and private addresses) and refuses `ws://` to any name; Firefox lets only loopback (`127.0.0.1`,
  `localhost`) through and refuses `ws://`/`http://` to LAN and Tailscale addresses even with the permission granted.

## Answers to research-browser.md's open points (Q6)

- **WebSocket is gated in Chrome today** (158): yes, at defaults, for `ws://` and `wss://` alike; Edge 159 the same.
  **Firefox 162 gates it at its defaults** too (no preference set; its own install has `permissions.default.local-network`
  = 0, ask).
- **A name that resolves to a LAN address prompts** (post-DNS check) in all three: a custom domain pointing at a LAN
  address is no way around the prompt.
- **Tailscale's 100.64.0.0/10 counts as local network** in all three, by literal, by MagicDNS name and through
  `tailscale serve` (whose certificate is valid, so nothing else fails): a tailnet receiver gets the prompt.
- **A Cloudflare quick tunnel resolves to public addresses: no prompt**, and it connects even with local network access
  denied. `ws://` to it is mixed content (so the tunnel's `wss://` is the only form).
- **`ws://127.0.0.1` and `ws://localhost` from https (M12):** not refused as mixed content in Chrome, Edge or Firefox,
  but they prompt (loopback) like `wss://`; with the permission they connect.
- **The bench's `fetch()` to its helper on `127.0.0.1` prompts** ("Access other apps and services on this device") in
  all three, over `http://` as over `https://`; once allowed the page's next query reads `granted` (how long it lasts
  was not measured; Firefox's defaults have `network.lna.temporary_permission_expire_time_ms` = 24 h).

## Left

- **Safari** (no Apple device): M12 for Safari, and whether WebKit has a prompt at all.
- **Tailscale Funnel** (not turned on, as agreed): expected like the quick tunnel (public addresses), not measured.
- **A named Cloudflare tunnel or an own domain with a public address:** not measured; by the quick tunnel's result
  (the check is on the connected address) they would not prompt.
- **How long an answer lasts** (Chrome's and Firefox's expiry, a browser restart) and **enterprise policies**
  (`LocalNetworkAccessAllowedForUrls`): not measured.
- **Windows Firewall:** not watched; no dialog was noticed, and every connection stayed on this PC.
