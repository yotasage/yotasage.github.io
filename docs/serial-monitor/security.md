# Serial monitor: security

What arrives on a port is untrusted input; so are saved logs, session files and (T5) shared scripts.

1. **Received bytes never become markup.** Text is drawn as text (`textContent` in the DOM rows, D14), never through
   `innerHTML`; ANSI sequences map to a fixed set of styles. No escape sequence may change the title, write the
   clipboard (OSC 52), open a link (OSC 8 is shown as plain text), resize anything or answer the device on its own
   (no automatic replies to device status queries in phase 1; T3's xterm.js mode turns its answering features off
   unless the visitor turns them on).
2. **Regexes are the visitor's own but can hang a worker:** every rule runs with a per-batch time check (D6,
   architecture §3); a rule that stalls is paused with its name, and the stream and other loggers go on.
3. **Files stay on the device.** Journals live in the origin's private storage; disk files go only where the visitor
   picked. No upload, no analytics, no third-party request; the harness checks every request stays on the site.
4. **Session files and saved logs** are parsed with limits (size, line length, number of loggers and rules); a bad
   part is left out and named, never run. Session files hold no port permission (the browser keeps those).
5. **Sending** only happens from a visitor action: the send bar, a macro, a repeat they started, or (T2) a trigger or
   script they made. A session file opened from elsewhere never starts macros, repeats or loggers by itself: it shows
   what it would start, and one click starts it.
6. **T5's Python devices** run in the Python playground's worker with its network off; a script from a link or file
   is shown and runs only after a click (D22).
7. **1200 baud on a Pico** asks first (D17); "Type in terminal" sends keys only while it is on and the terminal has
   focus, shown by a coloured frame.
8. **Storage** is listed in the storage manager with one button to clear the tool's keys and journals.
