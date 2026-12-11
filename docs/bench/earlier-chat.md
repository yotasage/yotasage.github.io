# Lab bench: the earlier chat, checked

Before this plan, the owner asked another chat (outside this repo, 2026-12) about controlling bench instruments from
the site. Its answers were a starting point, not facts. This page lists what it proposed and what measurement
(lab-setup.md) and research (research-*.md) found. Kept so the same ideas are not checked twice.

## Kept

- **Layers:** transport, SCPI helpers (binary blocks, a command queue per instrument, timeouts, error queue),
  small instrument classes added only with their first driver, drivers matched by `*IDN?`, a UI built from declared
  capabilities. Adopted in plan.md "Layers".
- **A dumb-pipe local helper** with an `Origin` check, bound to 127.0.0.1, all instrument knowledge in TypeScript.
  Adopted as D2, D3, D5; research adds `Host` checks, a token and the Local Network Access prompt.
- **A mock transport** for development and for visitors without instruments; **a generic driver and raw console**.
- **Safety:** never switch an output on at connect, explicit clicks, per-session limits, "All outputs off".
- **A shared `Trace` type** for analysers and VNAs; Touchstone; hand-offs to the plotter and FFT tool.
- **Browsers cannot open raw TCP or speak VXI-11**, and an https page cannot use an instrument's `http://` web
  server (mixed content, no CORS). Confirmed (research-browser.md §3, §5; the HMC8012 sends no CORS headers).
- **Build order** starting with a read-only instrument (the HMC8012) to test the layers and polling.

## Changed or corrected

| The chat said | What we found |
| --- | --- |
| Web Serial/WebUSB "later"; LAN plus a bridge is the dependable route | The owner wants every route (D1). Web Serial is the cheapest start: no helper, and the serial monitor's port layer exists |
| "WebUSB: no install" | On Windows WebUSB needs the instrument's driver swapped to WinUSB (Zadig), which hides it from VISA (research-browser.md §2) |
| HMC8012 commands "largely compatible with the 34410A" | Only partly: no `NPLC`, `INIT`, `TRIG:SOUR`, `CALC:STAT`; speed is `ADCRate`; an unknown query gets no reply at all (measured) |
| HMC8012 as a 6.5-digit meter (implied) | 5¾ digits, 480 000 counts; 5/10/200 readings/s at SLOW/MEDIUM/FAST |
| Screenshots "a few frames per second" (said of the RTB2004) | HMC8012: about 1 frame per second (PNG, ~1 s to make), and each frame holds the only session (measured) |
| A bridge is the only way to reach the LAN, so "the Pico's PC would also have to be the one you browse from" | True for the bridge; but the PicoVNA 5 software itself serves SCPI on TCP 5025, so the helper can just pass bytes to it (research-others.md §3; whether it supports the 108 is unconfirmed) |
| EL302RT manual only; EX752M "probably" manual | Both have no remote interface per their documents; confirm on the rear panels (research-others.md §2) |
| HMF2525 module choice | Confirmed: HO720 (USB VCP/RS-232), HO732 (USB/LAN), HO740 (GPIB); USB is VCP only, no USB-TMC |
| RSA306B "via the RSA API" | Route confirmed; the API is documented for Windows (the datasheet also names Linux); a browser cannot reach it directly |
| Not mentioned | The HMC8012 allows **one** remote session across raw socket and VXI-11; SCPI load can leave gaps in its own logging; `*RST` turns the ZNB8's RF on; the SMB100A can power up with RF on (lab-setup.md, research-rs.md) |

The RTB2004 parts of the chat (live and capture modes, `CHAN:DATA:POIN MAX`, `HCOP:DATA?`) are not checked here; the
RTB2004 commands are summarised in research-others.md §5.
