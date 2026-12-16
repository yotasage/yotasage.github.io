# Log hub: measurement kit M10 (M10, M15, M18)

Nothing here is Log hub code. Scratch pages and drivers for three of the plan's step-1 measurements
(docs/log-hub/measurements.md): the notification prompt, title and icon of a hidden page (M10), storage on a shared PC
(M15) and whether typed text leaves the machine (M18). Results: [docs/log-hub/notes-M10.md](../../../../../docs/log-hub/notes-M10.md).

Node built-ins only (Node 22 or later). The server listens on `127.0.0.1:8810`, the browsers' control ports are
`8812` (Edge), `8813` (Chrome), `8814` (Firefox). Browser start, CDP and BiDi come from `../m1/browsers.mjs`.

**Real windows appear on the screen**: headed Edge, Chrome or Firefox with throwaway profiles under the system temp
folder (`m1-<browser>-*`). Each run closes its windows and removes its profiles, also on a failure; a driver that is
killed leaves them behind (close the windows by hand, delete `%TEMP%\m1-*` and `%TEMP%\lh-m18-*`). One run at a time.

**Edge is always started with `guard()`** (`--disable-sync --disable-features=msImplicitSignin,...`): without it a new
Edge profile signs in to the Windows user's Microsoft account by itself and starts syncing, so a setting made in a
throwaway profile could reach the real one. `account()` reads from the closed profile whether it stayed signed out.

## Commands

```
node m10.mjs  --browser edge|chrome|firefox [--steps perm,allow,title,notify] [--block "^always block"] [--quiet off] [--grant pref]
node look.mjs --browser edge|chrome [--quiet off]
node m15.mjs  --browser edge|chrome|firefox [--mode normal,notif,guest,private] [--mb 50]
node m18.mjs  --browser edge|chrome [--on editor,spelling,predict] [--lang en-US] [--settle 25] [--wait 20] [--keep]
```

- **m10** `perm`: `Notification.requestPermission()` without a gesture, in a trusted click (CDP
  `Input.dispatchMouseEvent`, BiDi `input.performActions`), again after the prompt was closed, after a block, and after
  a reset. What the browser's window shows is read through UI Automation five times a second (`trace` in `lib.mjs`:
  every named element that was not there before the request); the prompt's buttons are pressed through their
  InvokePattern (`--dismiss`, `--block`, `--allow` are regular expressions on their names). Where no button can be
  pressed the state is set by CDP `Browser.setPermission` or BiDi `permissions.setPermission`, and the line says so.
  `allow`: one request in a click, allowed through the prompt. `title`: the page in a background tab, then in a
  minimised window (by Win32 where the browser ignores the request), changes `document.title` and its icon five times
  from a 1 s page timer and five times on a worker's message; the title carries the time of the change. Read: the tab
  item's name (the tab strip) and the main window's title (the taskbar) every 10 ms by PowerShell, the title CDP
  reports, and when the server got the request for the new icon. `notify`: one `new Notification()` titled
  "Log hub measurement (test)" (`silent`, closed by the page after 4 s) from the background tab; `toast` looks for it in
  the shell's windows. **Every `notify` shows a real notification.**
- **look** prints what Edge's window names after a request in a click (the quiet request's address-bar button).
- **m15** per mode: `persisted()`, `estimate()`, `persist()` without a gesture and in a click (a prompt is read and
  allowed through UI Automation), a 50 MB file in the origin private file system written and checked byte by byte; then
  the browser is closed and started again on the same profile folder (`reopen`, Edge and Chrome only) to see whether
  the file is still there. `notif` puts the notification permission into the profile before the first start
  (Chromium: a content setting in `Preferences`; Firefox: `permissions.default.desktop-notification`); `private` is
  `--inprivate` / `--incognito`, in Firefox the preference `browser.privatebrowsing.autostart`.
- **m18** starts the browser with `--log-net-log=<temp file> --net-log-capture-mode=Everything --disable-quic`, waits
  `--settle` seconds, types a marker (`LHM18-plain-zqxv`, `LHM18-off-zqxv`, `LHM18-area-zqxv`, by `Input.insertText`)
  and a misspelt sentence (key events) into a plain `<input>`, one with `spellcheck="false" autocomplete="off"` and a
  `<textarea>`, waits `--wait` seconds, closes the browser and reads the log: the markers in the events' text and in
  the bytes written to every socket (for TLS the log holds them before encryption; also as UTF-16 and inside gzip
  members), and every request to another host inside the typing window with its body size. Controls: the page's own
  request must be found in a plain socket, and TLS sockets must show readable requests. The log is deleted unless
  `--keep`. `--on` writes the profile's `Preferences` before the first start: `editor` =
  `browser.enable_editor_proofing` (Edge's Microsoft Editor), `spelling` = `spellcheck.use_spelling_service`
  (Chrome's enhanced spell check), `predict` = `browser.enable_text_prediction_v2` (Edge; not run).

## Known limits

- A `show` event is not proof of a visible toast: `toast` never found one for a throwaway profile.
- UI Automation reads names in the browser's language; the drivers start the browsers with `--lang=en-US`.
- `m18`: QUIC is switched off; request bodies compressed with anything but gzip are not opened (none was seen).
- Firefox is not started again on its profile in `m15`.
