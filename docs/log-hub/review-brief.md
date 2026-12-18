# Brief: an independent review of the Log hub's transport (O11) and of its reach test

This brief is given unchanged to two sessions of different models, each working alone. You are one of them. Your
report is read by the site's owner and by the Claude session that coordinates the Log hub; both will compare it with
the other model's report. Agreement between you is useful; **disagreement, argued with evidence, is more useful**.
Do not try to guess what the other reviewer will say.

## 1. Who and what this is for

- The site, https://yotasage.github.io, is one person's collection of browser tools (engineering calculators, PDF
  tools, a PCB viewer, a plotter, an FFT tool, an INL & DNL analyser, a serial monitor, Instrument control for lab
  instruments, and more). It is a **static export with no server of its own, ever**: everything runs in the visitor's
  browser. The owner built it so as not to depend on other people's sites. The owner does not review code; quality
  comes from harness checks against independent computations and from measured budgets.
- **Files a visitor gives a tool never leave the device.** The one planned exception is the **Log hub**: the only page
  on the site allowed to send data off the machine, and only with explicit consent at that machine, visibly while it
  runs. The rules for this are in `docs/connections/policy.md` (C1–C11, E1–E4).
- The Log hub collects logs from the site's other tools (the serial monitor, Instrument control) tab to tab and
  pushes them to a **receiver program on the visitor's own computer** (written in Rust and in Python, same protocol),
  from a machine where nothing can be installed: typically a university lab PC, with the receiver at home or in an
  office, reached through a Cloudflare named tunnel, Tailscale Funnel, or an own domain with a forwarded port. The
  data is encrypted end to end on top of TLS (a Noise handshake, sealed chunks), so the tunnel cannot read it.
- The use case behind it: the owner runs long measurements in a lab (hours to days, unattended) and wants the logs at
  home as they are made, without installing anything on the lab PC and without trusting a third-party service with
  the data. **Security and reliability are the top priorities**; speed is secondary as long as a busy serial feed
  (up to about 92 kB/s at 921,600 baud) keeps up.
- No site code for the Log hub exists yet. Planning, reviews and measurements have been done; the next steps are
  moving the serial monitor's logging engine into shared code, then the hub, then the connection policy's
  enforcement, then the remote link and the receivers (`docs/log-hub/plan.md`, section "Steps").

## 2. What to read

Work in the worktree `E:\repos\yotasage-log-hub` (branch `log-hub`). Read these first, in this order:

1. `CLAUDE.md` (repository root): the site's hard constraints and the owner's standing preferences. Read the
   sections "Hard constraints", "Working with Claude" and the Log hub entry under "Layout and conventions".
2. `docs/log-hub/plan.md`: goal, decisions D1–D86, open question O11, steps. **It is about 39 kB: list its headings
   with a search first and read it by range.**
3. `docs/connections/policy.md`: the rules for any connection beyond the site.
4. `docs/log-hub/protocol.md`: the link protocol, version 1, reviewed four times and **not frozen yet**: the
   transport choice is the last thing holding it.
5. `docs/log-hub/research-o11.md`: **the two previous agents' recommendations on O11**: one without the project's
   findings (POST only), one with them (WebSocket only, POST reserved). It is a faithful summary of their reports.
6. `docs/log-hub/notes-D60.md`: the reach test from the owner's lab, 2026-12-14 to 2026-12-17 (three routes, three
   browsers, a laptop, an Android phone, a run of days), and `docs/log-hub/findings.md` (what the measurements mean).
7. As you need them: `docs/log-hub/reviews.md` (earlier review rounds, including O11's trade-offs),
   `measurements.md` and the `notes-M<n>.md` it points to (hidden tabs, Web Locks, freezes, CSP, crypto rates),
   `remote-link.md`, `research-network.md`, `research-browser.md`.
8. The reach test kit, `scripts/harness/log-hub/reach/`: `README.md` and `GUIDE.md` first, then `server.mjs` (the
   receiver stand-in), `reach.html`, `reach.js`, `target.js`, `extra.js` (the page and its worker), `live.mjs` (the
   session runner), `test.mjs` and `ui.mjs` (its checks).

**No file over 40 kB is read whole** (`reach.js` and `server.mjs` are close to it): search for the functions you need
and read ranges.

## 3. Your tasks

### Task A: O11, WebSocket or POST

Recommend **WebSocket only, POST only, or both** (and if both: which is primary, which is the fallback, and the exact
rule for switching each way). Then:

- **Test the two previous recommendations against each other.** Where is each right, where wrong, where does it
  overreach? In particular: how much does the reach test's record of POSTs that never failed prove, given how they
  were sent; how much should a protocol already written around one ordered connection weigh; and how real is the risk
  of networks that refuse WebSocket upgrades for this tool's users (university and company networks)?
- Weigh **security** for each choice: the receiver's attack surface in both languages (parsers, request smuggling,
  upgrade handling, resource exhaustion), what an attacker who finds the receiver's public address can do (the reach
  test's public Funnel address drew scanners within a day: `notes-D60.md`), replay and reordering, what the tunnel
  operator sees, CORS and `Origin` checks, and the browser side (CSP `connect-src`, the policy's single link module).
- Weigh **reliability**: detection of a dead link on both sides, resume without loss or duplication, behaviour in
  hidden tabs and workers, back-pressure, a busy feed for days, route failures (the Funnel outage), Cloudflare's own
  restarts.
- Say **what `protocol.md` must change** for your choice (section by section, briefly) and what should be specified
  now even if not built (so a later change of transport does not reopen the core).

### Task B: the reach test, what to add or change

The owner wants the foundation of knowledge and experience strengthened before code is written. Review the kit and
propose **additions or changes that would most reduce the risk of building the Log hub wrongly**, with security and
reliability first. Consider at least:

- the **busy-feed measurement** both previous agents named as missing (up to 92 kB/s for hours, over each transport,
  WebSocket with the protocol's window rather than stop-and-wait, POST sent as a request that needs no preflight);
- whether the kit measures what the protocol will actually do (sealed chunks, acknowledgements, resume after a drop,
  idempotent retries, a lost answer after the receiver stored a chunk), and how to exercise resume under real drops;
- fault injection the owner can run safely: killing and restarting the tunnel client, the receiver, the network
  adapter; sleep of the receiver's PC; a second receiver address;
- **the kit's own security**: its public address, its token (shown on the page for the first two hours of a session
  with `--show-token`; otherwise typed), what the scanners could and could not reach, what it logs and keeps;
- what can only be learnt at the lab, what can be learnt on one PC, and what needs other networks (another
  university, a company proxy, a phone network) or Safari;
- anything the kit records that is misleading or that nobody would act on.

For each proposal give: **what question it answers and which decision it feeds**, how it works (enough that a coding
agent can build it: files, functions, what the page and the server do), how long a run takes and what the owner must
do at the lab, its pass/fail or decision criterion, the effort (small, medium, large), and **any risk to the owner**
(exposure of the receiver, the token, the PC, data). Order the proposals by value.

### Task C: anything else the foundation needs

From the whole of section 2: what is missing, risky or wrong in the plan for a tool whose first duties are security
and reliability, that the owner should know **before** the engine move and the hub are built. Keep it to what matters;
no style notes.

## 4. Rules

- **Read and research only.** Change no file except your own report (section 5). Do not commit, do not install
  anything, do not start the kit's server, browsers or tests: a long reach run of the owner's is live on port 8787
  with public addresses, and it must not be disturbed. Do not contact the owner's hosts (`reachtest.yotasage.com`,
  `*.ts.net`) or any receiver.
- **Never search the owner's home folder or any OneDrive folder** (no recursive listing or search over them).
- Use web search and documentation for public facts: browser vendors, MDN, the WHATWG Fetch and WebSockets specs,
  RFC 6455, RFC 9110–9114, Cloudflare and Tailscale documentation, the Noise specification, and engineering
  write-ups. Prefer primary sources; give a URL for each fact you rely on.
- Label every claim: **[M]** measured in this repository (name the notes file), **[S]** a public source (URL),
  **[J]** your own judgement. Say when sources disagree or are old.
- Write for a reader who decides, not for a reviewer of style: plain words, concrete numbers, no filler.

## 5. Your report

Write it to the file the owner names when starting your session, in `docs/log-hub/`, in Markdown, **under 35 kB**
(split into a second file named after the first with `-2` if needed). Structure:

1. **Summary** (at most 15 lines): your O11 recommendation in one sentence, the three proposals for the reach test
   that matter most, and the most important point from Task C.
2. **O11** (Task A): recommendation, switch rule if any, reasons ranked by weight, your verdict on each previous
   agent's main arguments, security and reliability for each option, the changes to `protocol.md`, what would change
   your answer.
3. **The reach test** (Task B): the proposals as a table (question, decision fed, effort, owner's part, risk), then
   each proposal in detail, in order of value.
4. **The foundation** (Task C).
5. **Open questions for the owner**: each one a decision only the owner can make, with your recommendation.
6. **Sources** with URLs, and the repository files you read.
