# Log hub: notes of measurements M10, M15, M18

Measured 2026-12-14 (Fable 5.2) with `scripts/harness/log-hub/measure/m10/` (commands in its README): real headed
windows, throwaway profiles, pages on `http://127.0.0.1:8810`. Edge 159.0.4402.55, Chrome 158.0.8127.109, Firefox
162.0, Windows 11 build 26300, UI language en-US. Do Not Disturb was **off** (read, never set). Marks: **M** measured,
**S** state set by CDP/BiDi or a preference instead of through the prompt, **R** only read.

## M10 notifications, title and icon

| `requestPermission()` | Edge | Chrome | Firefox |
| --- | --- | --- | --- |
| without a gesture (M) | no prompt, `default` after 1.1–1.8 s | prompt (Allow, Block, Close), pending | no prompt, `default` in 7 ms, an address-bar icon |
| in a trusted click (M) | **no prompt**, `default` after 1.1–2.0 s; the tab is named "Permission requested, press F6 to respond", a "Notifications blocked" button was in the address bar in 1 of 2 looks | prompt after 0.4 s, pending | door hanger (Allow, Always Block), pending; a click on the page does not close it |
| prompt closed (M) | nothing to close | Close: `default` | not closed (Esc not tried) |
| asked again (M) | a second request in the same page load stayed **pending** for over 6 s with nothing shown (3 of 3 runs) | prompts again | prompts again after a reload |
| blocked | S (CDP) | M, Block: `denied` | M, Always Block: `denied` |
| asked after the denial (M) | `denied` in 7–9 ms, no prompt | `denied` in 18 ms, no prompt | `denied` in 0–1 ms, no prompt |
| allowed | S (CDP) | M, Allow: `granted` | M, Allow: `granted` (after a BiDi reset to "ask") |

Title and icon of a hidden page, five changes 1 s apart from a page timer and five on a worker's message (M; delay
from the change to where it was read, median):

| | Edge | Chrome | Firefox |
| --- | --- | --- | --- |
| tab strip, background tab | 2–17 ms | 0–9 ms | 7–17 ms |
| window title (taskbar), minimised | about 205 ms | about 205 ms | 17–20 ms |
| request for the new icon | 2–10 ms | 1–5 ms | 102–108 ms |

In Edge (2 runs) and Firefox every change arrived, timer and worker alike. Chrome (2 runs) was irregular in 6 of 8
phases: the page's timer and the worker's messages came in bursts or 2.4–5 s apart, a title reached the tab strip up
to 2.5 s late, icon requests were skipped, and in one phase 1 of 5 titles was seen while it ran. Title and icon were
right at the end each time but once (icon). Other sessions kept the PC busy; the cause was not looked for.

`new Notification()` from a hidden background tab of a page without a service worker (permission granted): the
`show` event fired after 1–14 ms (Edge), 1 ms (Chrome), 31 ms (Firefox). Four real notifications in total.

## M15 storage (M; quota as `estimate()` reports it)

| | `persist()` | quota | 50 MB in OPFS | after the browser closed |
| --- | --- | --- | --- | --- |
| Edge, Chrome: fresh profile | `false` at once, no prompt, also in a click | 10 GiB | written in 0.2 s, read back right | still there |
| Edge, Chrome: notifications allowed (S, content setting) | `true` in 1 ms, `persisted()` true | 10 GiB | | |
| Edge, Chrome: guest window | `false` | 10 GiB | as above | **gone** |
| Edge InPrivate, Chrome Incognito | `false` | 10 GiB | as above | **gone** |
| Firefox: fresh profile | **prompt** ("Allow … to store data in persistent storage?"), also without a gesture; pending until answered; Allow: `true` | 10 GiB, 465 GiB once persistent | written in 0.1 s, right | not checked |
| Firefox: notifications allowed (S, preference) | the same prompt | | | |
| Firefox: private (S, `browser.privatebrowsing.autostart`) | `false` in 1 ms, no prompt | 10 GiB | **`SecurityError`** from `getDirectory()` | |

## M18 typed text (M; the browser's own network log, 41 s typing window)

| case | markers in the bytes sent | requests to other hosts in the window |
| --- | --- | --- |
| Edge, defaults (2 runs) | none in 148 kB | `edge.microsoft.com/componentupdater` (2 POST), `edge-consumer-static.azureedge.net/mouse-gesture/config.json` |
| Edge, Microsoft Editor on (S, `browser.enable_editor_proofing`, `spellcheck.use_spelling_service`; 2 runs) | `LHM18-plain`, `LHM18-area` and the sentence; **not** `LHM18-off` | 16–19 POST to `editor.svc.cloud.microsoft/NLEditor/TileCheck/V1` (390–444 B each), while the plain field and the textarea were typed in, none during the third field |
| Chrome, enhanced spell check on (S, `spellcheck.use_spelling_service`) | the same two markers and the sentence; not `LHM18-off` | 18 POST to `www.googleapis.com/spelling/v2/spelling/check` (65–119 B), same pattern |

Controls passed (the page's own request found in a plain socket, 15–18 TLS sockets readable). Edge was started
with `guard()` and QUIC off.

## Surprises

- **Edge shows no notification prompt, even in a click.** A fresh profile gets a quiet request: `default` after a
  second or two, at most a "Notifications blocked" button in the address bar. The preference
  `profile.content_settings.enable_quiet_permission_ui.notifications: false` changed nothing. A second request in the
  same page load never answered. So in Edge the hub cannot get notifications by asking; the visitor allows them
  from the address bar.
- **A new Edge profile signed in to the owner's Microsoft account by itself** and said "We are now syncing your
  browsing data" (read from the window in M15). Seven Edge runs of this step happened before the kit's `guard()`
  switches; two of them carried a setting (quiet requests off; notifications allowed for `127.0.0.1:8810`), each alive
  about a minute. With `guard()` the profiles stay signed out (R, `Local State`). `../m1/browsers.mjs` has no guard.
- **`estimate()` is no gauge in Edge and Chrome**: quota is always usage + 10 GiB, also in guest and private windows.
- **Firefox's `persist()` is a prompt**, and Firefox has **no OPFS in private windows**.
- A `show` event is no proof of a toast: no toast window was found by UI Automation for any browser's throwaway
  profile.

## Not measured

- Whether Windows displayed the toasts (see above), and Focus Assist **on** (no setting was changed).
- Chrome's hidden-page stalls on a quiet PC; Firefox's prompt closed with Esc; Chrome at its defaults in M18; Edge's
  text prediction; `type="password"`; Firefox started again on its profile; Safari.

## For the coordinator to merge

- **measurements.md M10**: "**Measured 2026-12-14**, see [notes-M10.md](notes-M10.md): Chrome and Firefox prompt in a
  click (Chrome also without one); Edge never prompts (quiet request, `default`); after a denial all three answer
  `denied` without a prompt; a hidden page's title reaches the tab strip in under 20 ms and the taskbar in about
  0.2 s, its icon is fetched within 0.1 s (Chrome irregular on a busy PC); `show` fires from a hidden tab without a service worker. Left: a visible
  toast, Focus Assist on, Safari."
- **M15**: "**Measured 2026-12-14**: Chromium's `persist()` is `false` in a fresh profile and `true` once notifications
  are allowed; Firefox prompts; `estimate()` shows 10 GiB in Chromium whatever the disk; OPFS takes 50 MB everywhere
  but Firefox private windows (`SecurityError`); guest and private files are gone at close."
- **M18**: "**Measured 2026-12-14**: at Edge's defaults nothing typed is sent; with Microsoft Editor (Edge) or enhanced
  spell check (Chrome) on, a plain input and a textarea are sent while typed, a field with `spellcheck="false"` is not."
- **research-browser.md Q5**: Windows 11 "Unsure" becomes: `show` fires in all three, a visible toast not confirmed.
  Add under Permission: Edge 159 gives a quiet request even in a click; Firefox answers `default` without a gesture.
- **Q8**: both "Unsure" marks measured as in M15; the Quota line needs "as `estimate()` reports: usage + 10 GiB in
  Chromium".
- **plan.md D22** confirmed and stronger: banner, title marker and icon work hidden in all three; notifications are
  an extra that Edge visitors must allow in the address bar; never await `requestPermission()` without a time limit.
- **D39**: `persist()` is quiet only in Chromium. In Firefox call it in the start click, with a line saying why, and
  never wait for its answer before the journal starts.
- **R7**: show `usage`, not a share of quota; the limit is found by a failed write (`QuotaExceededError`). In Firefox
  private windows there is no OPFS: say so and keep the journal in memory. Guest and private windows lose everything
  at close: warn at the start.
- **Token field**: `spellcheck="false"` is required (measured), with `autocomplete="off"`; say in security.md that
  without it Edge's Editor and Chrome's enhanced spell check send the token to Microsoft or Google.
- **For the owner**: check that Edge's "Quiet notification requests" is still on and that `127.0.0.1:8810` is not in
  the notification allow list; the m1 kit should start Edge with the same guard.
