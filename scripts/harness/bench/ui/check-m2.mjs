// Instrument control, the page in a browser: the checks of step M2 (t1–t8, t9 for BL531, t10 for BL553 and t11 for L2's logging modes), a log's rate and format, the size an
// hour beside Start, and "Stop after" / "Stop at" (D69–D71). Called by check.mjs after step K4's checks (and alone
// with `--m2`). One run of a minute does most of it: meter 1 is set to the mean over 10 s as plain CSV on its card's
// back, a run stop time of 0:01 is chosen before Start all, and the run stops by itself; its files are then read:
// the mean file's rows (mean within min..max, count > 0, 10 s apart), the events file's `scheduled-stop` line, and
// the every-reading files' growth against the size shown before the start. Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { CONTRAST } from './check-x4.mjs';
import { button, LANGUAGE, OVERFLOW, PANELS, READ_FILES, READ_PANELS, SESSION, THEME_GROUP } from './dom.mjs';

const CARD = (n) => `${PANELS}[${n}]`;
const IN = (n, sel) => `${CARD(n)}.querySelector('${sel}')`;
const RUN_STOP = `${SESSION}.querySelector('[data-testid="bench-stop"]')`;
const STOP_OF = (scope) => `${scope}.querySelector('[data-testid="bench-stop"]')`;
/** Sets a field or select as typing or picking would (React sees the change). */
const SET = (el, value) => `(() => { const e = ${el}; if (!e) return false; const proto = e.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true; })()`;
const STOP_STATE = (el) => `(() => { const s = ${el}; if (!s) return null; const said = s.querySelector('[role="status"]'); const why = s.querySelector('[data-said="refused"]');
  return { stop: s.dataset.stop, said: said ? said.textContent : '', left: said && said.dataset.left !== undefined ? Number(said.dataset.left) : null, why: why ? why.textContent : '' }; })()`;
const SIZES = `${PANELS}.map((p) => { const s = p.querySelector('[data-testid="bench-size"]'); return s ? Number(s.dataset.bytes) : 0; })`;
const SIZE_ALL = `(() => { const s = ${SESSION}.querySelector('[data-testid="bench-size-all"]'); return s ? { bytes: Number(s.dataset.bytes), text: s.textContent } : null; })()`;
/** BL531: the stop tags (time left) in a scope: scope (run or inst), seconds left, text, right edge past the window. */
const TAGS = (scope) => `[...${scope}.querySelectorAll('[data-testid="bench-stop-tag"]')].map((e) => ({ scope: e.dataset.scope, left: Number(e.dataset.left), text: (e.querySelector('[data-visible]') || e.firstChild).textContent, all: e.textContent, mark: e.querySelector('svg') !== null, past: e.getBoundingClientRect().right > innerWidth + 0.5, key: (e.closest('[data-order-key]') || { dataset: {} }).dataset.orderKey }))`;
const STRIP = `document.querySelector('[data-testid="bench-log-strip"]')`;
const DROPPED = `(() => { const d = document.querySelector('[data-testid="bench-stop-dropped"]'); return d ? d.textContent : null; })()`;

/** Two sizes an hour of one snapshot (or a moment apart): within 5 %. */
const near = (a, b) => Math.abs(a - b) <= 0.05 * Math.max(Math.abs(a), Math.abs(b), 1000);
/** BL559: one instrument's size an hour read at two times with the same plan. The worker's figure follows the length
 * of the last reading (`d.dddddddde±dd`, a HMC row of 30 or 31 characters with its `;;hh:mm:ss:mmm` and CR LF), so a
 * reading that changes sign moves it by one character of the row; two are allowed. */
const nearRow = (a, b) => Math.abs(a - b) <= (2 / 30) * Math.max(Math.abs(a), Math.abs(b), 1000);
/** BL559: every size an hour at once (one evaluation, so from one render): beside each Start, Start all, and the plan's
 * size on meter 1's back when it shows. */
const SNAP = `({ sizes: ${SIZES}, all: ${SIZE_ALL}, back: (() => { const b = ${IN(0, '[data-testid="bench-plan-size"]')}; return b ? Number(b.dataset.bytes) : null; })() })`;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

/** L2: picks a plan in a plan control (`PlanControl`, the mode and its controls under it) as a visitor would: the mode,
 * then its seconds, the format and "Only when it changes". `value` as the page's `planValue`: `every-hmc`, `every-csv-chg`,
 * `interval-5-hmc`, `mean-10`. `scope` is an expression of an element holding the control. */
async function pickPlan(page, scope, value) {
  const chg = value.endsWith('-chg');
  const [mode, a, b] = (chg ? value.slice(0, -4) : value).split('-');
  const q = (f) => `${scope}.querySelector('[data-field="${f}"]')`;
  await page.eval(SET(q('mode'), mode));
  await sleep(150);
  if (mode !== 'every') { await page.eval(SET(q('seconds'), a)); await sleep(150); }
  const fmt = mode === 'every' ? a : mode === 'interval' ? b : null;
  if (fmt !== null) { await page.eval(`(() => { const r = ${scope}.querySelector('[data-field="format"][value="${fmt}"]'); if (r && !r.checked) r.click(); return 1; })()`); await sleep(150); }
  await page.eval(`(() => { const c = ${q('changes')}; if (c && c.checked !== ${chg}) c.click(); return 1; })()`);
  await sleep(150);
}
const PLAN_OF = (n) => IN(n, '[data-testid="bench-plan"]');

/** Sets a stop time in a stop field: mode `after` or `at`, then Set. */
async function setStop(page, field, mode, text) {
  await page.eval(SET(`${field}.querySelector('[data-act="stop-mode"]')`, mode));
  await sleep(100);
  await page.eval(SET(`${field}.querySelector('[data-act="stop-time"]')`, text));
  await sleep(100);
  await page.click(`${field}.querySelector('[data-act="stop-set"]')`);
  await sleep(300);
}

/** Bytes an hour of a HMC data file's rows, from their own times (header lines left out). */
function rowsPerHour(text) {
  const lines = text.split('\r\n').filter((l) => /;\d{2}:\d{2}:\d{2}:\d{3}$/.test(l));
  if (lines.length < 3) return { n: lines.length, perHour: Number.NaN };
  const ms = (l) => { const m = /(\d{2}):(\d{2}):(\d{2}):(\d{3})$/.exec(l); return ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]); };
  const span = ms(lines[lines.length - 1]) - ms(lines[0]);
  let bytes = 0;
  for (const l of lines) bytes += Buffer.byteLength(l) + 2;
  // n rows cover n periods of span / (n − 1).
  return { n: lines.length, perHour: (bytes * 3600_000 * (lines.length - 1)) / (lines.length * span) };
}

/** The rows of a mean file in plain CSV: `#` lines, a line of names, then time, mean, min, max, count. */
function meanRows(text) {
  const lines = text.split(/\r?\n/).filter((l) => l !== '');
  const head = lines.findIndex((l) => !l.startsWith('#'));
  if (head < 0) return { why: 'no line of names' };
  const names = lines[head].split(',');
  const col = (re) => names.findIndex((n) => re.test(n));
  const at = { mean: col(/ mean/), min: col(/ min/), max: col(/ max/), count: col(/^count$/) };
  if (names[0] !== 'Time' || Object.values(at).some((i) => i < 0)) return { why: `names "${lines[head]}"` };
  const rows = lines.slice(head + 1).map((l) => {
    const c = l.split(',');
    return { t: Date.parse(c[0]), mean: Number(c[at.mean]), min: Number(c[at.min]), max: Number(c[at.max]), count: Number(c[at.count]) };
  });
  return { names: lines[head], comments: head, rows };
}

export async function m2Checks(page, { check, boot, shots, download }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  await page.size(1280, 900);
  await page.eval(`localStorage.removeItem('bench.settings'); sessionStorage.removeItem('bench.stopTimes'); 1`);
  await page.eval(`history.replaceState(null, '', location.pathname + '#sim'); 1`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await boot(page);
  await until('every size an hour', 8000, async () => (await page.eval(SIZES)).slice(0, 3).every((b) => b > 0));

  // ---- t1: the defaults, the size an hour beside every Start and Start all, changing with the rate -------------------------
  const panels = await page.eval(READ_PANELS);
  // BL559: each comparison of sizes read at one time uses one snapshot (SNAP); a size read at two times (meter 2, meter 1
  // before and after its plan) is compared within what a reading's length allows (nearRow) or by far more than that.
  const before = await page.eval(SNAP);
  const stop0 = await page.eval(STOP_STATE(RUN_STOP));
  await page.click(IN(0, '[data-act="flip"]'));
  await until('the plan on the back', 3000, () => page.eval(`${IN(0, '[data-testid="bench-plan"]')} !== null`));
  const defaultPlan = await page.eval(`${IN(0, '[data-testid="bench-plan"]')}.dataset.plan`);
  const back0 = await page.eval(SNAP);
  await pickPlan(page, PLAN_OF(0), 'mean-10');
  await until('the mean chosen', 3000, () => page.eval(`${IN(0, '[data-testid="bench-plan"]')}.dataset.plan === 'mean-10'`));
  await sleep(300);
  const after = await page.eval(SNAP);
  check('t1 every reading in the HMC format by default; the size an hour beside every Start and Start all, smaller for a 10 s mean',
    defaultPlan === 'every-hmc' && before.sizes.slice(0, 3).every((b) => b > 1000) && before.sizes[3] === 0 && before.all !== null && stop0 !== null && stop0.stop === 'none'
    && near(before.all.bytes, sum(before.sizes)) && back0.back !== null && near(back0.back, back0.sizes[0]) && nearRow(back0.sizes[0], before.sizes[0])
    && after.sizes[0] > 0 && after.sizes[0] < before.sizes[0] / 10 && after.back !== null && near(after.back, after.sizes[0]) && nearRow(after.sizes[1], before.sizes[1])
    && after.all !== null && near(after.all.bytes, sum(after.sizes)) && before.all.bytes - after.all.bytes > 0.5 * before.sizes[0],
    `default "${defaultPlan}"; beside Start ${before.sizes.join(' / ')} B an hour (the supply without a live output none), Start all "${before.all && before.all.text}" (${before.all && before.all.bytes} B); flipped: meter 1 ${back0.sizes[0]}, its back ${back0.back}; meter 1 at a 10 s mean ${after.sizes[0]} B an hour (back ${after.back}), meter 2 ${after.sizes[1]}, Start all ${after.all && after.all.bytes} B of ${sum(after.sizes)}; the run's stop field ${JSON.stringify(stop0)}`);

  // ---- t2: the chosen plan is listed among the instruments that differ, and taken back from there ---------------------------
  await page.click(`document.querySelector('[data-act="settings"]')`);
  await until('the settings', 3000, () => page.eval(`document.querySelector('[data-testid="bench-settings"]') !== null`));
  const differ = await page.eval(`[...document.querySelectorAll('[data-set="differ"] li[data-differ="plan"]')].map((li) => li.dataset.key + ': ' + li.innerText.replace(/\\s+/g, ' ').trim())`);
  const toolPlan = await page.eval(`document.querySelector('[data-set="plan-tool"] [data-plan]').dataset.plan`);
  const modelPlan = await page.eval(`document.querySelector('[data-set="plan-HMC8042"] [data-plan]').dataset.plan`);
  await page.click(`document.querySelector('[role="tab"][data-tab="instruments"]')`); // Settings is a view: left by its neighbour's tab
  check('t2 the plan is a setting at the tool, model and instrument levels; the one of its own is listed among those that differ',
    differ.length === 1 && differ[0].startsWith(`HMC8012:${panels[0].serial}`) && /Mean over 10 s, plain CSV/.test(differ[0]) && toolPlan === 'every-hmc' && modelPlan === '',
    `differ: ${JSON.stringify(differ)}; tool "${toolPlan}", HMC8042 "${modelPlan || 'as the tool'}"`);

  // ---- t3: a stop chosen before the start is shown with Cancel; Cancel takes it away ----------------------------------------
  await setStop(page, RUN_STOP, 'after', '1:00');
  const chosen = await page.eval(STOP_STATE(RUN_STOP));
  await page.click(`${RUN_STOP}.querySelector('[data-act="stop-cancel"]')`);
  await sleep(200);
  const cancelled = await page.eval(STOP_STATE(RUN_STOP));
  await setStop(page, RUN_STOP, 'after', '1:5');
  const badFormat = await page.eval(STOP_STATE(RUN_STOP));
  await setStop(page, RUN_STOP, 'at', '23:59');
  const atChosen = await page.eval(STOP_STATE(RUN_STOP));
  await page.click(`${RUN_STOP}.querySelector('[data-act="stop-cancel"]')`);
  await sleep(200);
  check('t3 before a start a stop time is shown with Cancel, which takes it back; a time not h:mm is refused in place',
    chosen.stop === 'chosen' && /Stops 1:00 after Start all/.test(chosen.said) && cancelled.stop === 'none' && badFormat.stop === 'none' && /h:mm/.test(badFormat.why)
    && atChosen.stop === 'chosen' && /Stops at .*23:59:00 once started/.test(atChosen.said) && (await page.eval(STOP_STATE(RUN_STOP))).stop === 'none',
    `"${chosen.said}" then Cancel → ${cancelled.stop}; "1:5" → "${badFormat.why}"; Stop at 23:59 → "${atChosen.said}"`);

  // ---- t4: stop after 0:01 chosen before Start all stops every log by itself at 60 s, without the question ----------------
  await setStop(page, RUN_STOP, 'after', '0:01');
  const sizeShown = await page.eval(SIZES);
  const t0 = Date.now();
  await page.click(button(SESSION, 'Start all'));
  await until('logging', 5000, () => page.eval(`${SESSION}.dataset.logging !== undefined`));
  await until('the run stop time', 5000, () => page.eval(`(${STOP_STATE(RUN_STOP)} || {}).stop === 'set'`));
  const running = await page.eval(STOP_STATE(RUN_STOP));
  // A plan changed before the run's log of meter 1 has gathered a reading applies at once (setPlan; since BL530 the
  // page sends every change at once), so the "next start" note would show and go: let it take readings first.
  await sleep(1500);
  // While it runs: a plan changed on meter 1's back applies at the next start, and says so; changed back, it does not.
  await pickPlan(page, PLAN_OF(0), 'every-csv');
  await until('applies at the next start', 3000, () => page.eval(`${IN(0, '[data-said="next"]')} !== null`));
  const next = await page.eval(`${IN(0, '[data-said="next"]')}.textContent`);
  await pickPlan(page, PLAN_OF(0), 'mean-10');
  await until('the note gone', 3000, () => page.eval(`${IN(0, '[data-said="next"]')} === null`));
  // 390 px while it runs, the card's back with its plan and stop fields in sight.
  await page.size(390, 844, true);
  await sleep(500);
  await page.eval(`${IN(0, '[data-testid="bench-plan"]')}.scrollIntoView(); 1`);
  await sleep(300);
  const stripRun = await page.eval(TAGS(STRIP));
  const phone = await page.eval(`({ ...${OVERFLOW}, wide: [...document.querySelectorAll('[data-testid="bench-session"] *, [data-testid="bench-plan"] *, [data-testid="bench-stop"] *, [data-testid="bench-log-strip"] *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length })`);
  await shot('m2-phone');
  await page.size(1280, 900);
  await page.click(`${THEME_GROUP}.querySelectorAll('button')[1]`);
  await sleep(400);
  const dark = await page.eval(CONTRAST('[data-testid="bench-stop"]'));
  await page.click(`${THEME_GROUP}.querySelectorAll('button')[0]`);
  await page.click(LANGUAGE);
  await until('Bokmål', 5000, () => page.eval(`/Stopper om/.test((${STOP_STATE(RUN_STOP)} || {}).said || '')`)).catch(() => {});
  const nb = await page.eval(STOP_STATE(RUN_STOP));
  await page.click(LANGUAGE);
  await until('stopped by itself', 70000, () => page.eval(`${SESSION}.dataset.logging === undefined`), 100);
  const stoppedMs = Date.now() - t0;
  const asked = await page.eval(`${SESSION}.querySelector('[role="group"][aria-labelledby]') !== null || document.querySelector('[data-act="stop-all"][aria-expanded="true"]') !== null`);
  const afterStop = await page.eval(STOP_STATE(RUN_STOP));
  check('t4 Stop after 0:01 set before Start all: the time left is shown, and every log stops by itself at 60 ± 2 s without a question',
    running.stop === 'set' && running.left >= 55 && running.left <= 60 && stoppedMs >= 58_000 && stoppedMs <= 63_000 && !asked && afterStop.stop === 'none',
    `"${running.said}" (${running.left} s left); stopped ${(stoppedMs / 1000).toFixed(1)} s after the click, ${asked ? 'asking' : 'asking nothing'}; then the field is ${afterStop.stop}`);
  check('t5 a plan changed during a log says it applies at the next start; at 390 px nothing overflows; dark has contrast; Bokmål',
    /Applies at the next start: this log goes on as Mean over 10 s, plain CSV/.test(next) && phone.scroll <= phone.inner && phone.wide === 0 && dark.min >= 4.5 && /Stopper om .* kl\./.test(nb.said),
    `"${next}"; 390 px scrollWidth ${phone.scroll} of ${phone.inner}, ${phone.wide} past the edge; dark contrast ${dark.min.toFixed(2)} (${dark.n} texts); NB "${nb.said}"`);

  // ---- t6: the files: the 10 s mean as plain CSV, the scheduled-stop line, the growth the size foretold --------------------
  await until('every file finished', 8000, async () => (await page.eval(READ_FILES)).filter((f) => !f.recovered).every((f) => f.state === 'ready'), 100).catch(() => {});
  const files = (await page.eval(READ_FILES)).filter((f) => !f.recovered);
  const avg = files.find((f) => f.name.startsWith(`HMC8012_${panels[0].serial}_`) && f.name.endsWith('_avg10s.csv'));
  const ev = files.find((f) => /events/i.test(f.name));
  const mean = avg === undefined ? { why: 'no _avg10s.csv file' } : meanRows(await download(page, avg.name));
  const evText = ev === undefined ? '' : await download(page, ev.name);
  const sched = evText.split(/\r?\n/).find((l) => /\bscheduled-stop\b/.test(l)) ?? '';
  const rows = mean.rows ?? [];
  const steps = rows.slice(1).map((r, i) => r.t - rows[i].t);
  check('t6 a 10 s mean as plain CSV: an _avg10s.csv file whose rows have the mean within min..max and a count, 10 s apart; a scheduled-stop line',
    avg !== undefined && rows.length >= 5 && rows.length <= 7 && rows.every((r) => Number.isFinite(r.mean) && r.min <= r.mean && r.mean <= r.max && r.count > 0 && Number.isInteger(r.count))
    && steps.every((s) => s === 10_000) && rows.every((r) => r.t % 10_000 === 0) && /stopped=.*HMC8012/.test(sched) && /at=/.test(sched),
    avg === undefined ? `no mean file among ${files.map((f) => f.name).join(', ')}` : mean.why ? `${avg.name}: ${mean.why}`
      : `${avg.name}: ${mean.comments} # lines, "${mean.names}", ${rows.length} rows (counts ${rows.map((r) => r.count).join(' ')}), steps ${[...new Set(steps)].join('/')} ms; events: "${sched.slice(0, 120)}"`);

  const grown = [];
  for (const i of [1, 2]) {
    const f = files.find((x) => x.name.includes(panels[i].serial) && /\.CSV$/.test(x.name));
    if (f === undefined) { grown.push({ who: panels[i].serial, why: 'no file' }); continue; }
    const r = rowsPerHour(await download(page, f.name));
    grown.push({ who: `${panels[i].model} ${panels[i].serial}`, shown: sizeShown[i], ...r, off: r.perHour / sizeShown[i] - 1 });
  }
  check('t7 the size an hour shown before the start is within 10 % of how fast the files grew (a meter and a supply, every reading)',
    grown.length === 2 && grown.every((g) => g.why === undefined && g.n >= 30 && Math.abs(g.off) <= 0.1),
    grown.map((g) => (g.why ? `${g.who}: ${g.why}` : `${g.who}: shown ${g.shown} B an hour, grew ${Math.round(g.perHour)} (${(g.off * 100).toFixed(1)} %, ${g.n} rows)`)).join('; '));

  // ---- t8: during a run a stop time is set at once and Cancel takes it from the worker; a reload says it was dropped -----
  await page.click(button(SESSION, 'Start all'));
  await until('logging again', 5000, () => page.eval(`${SESSION}.dataset.logging !== undefined`));
  await setStop(page, RUN_STOP, 'after', '0:30');
  await until('set at once', 3000, () => page.eval(`(${STOP_STATE(RUN_STOP)} || {}).stop === 'set'`));
  const live = await page.eval(STOP_STATE(RUN_STOP));
  await page.click(`${RUN_STOP}.querySelector('[data-act="stop-cancel"]')`);
  await until('cancelled', 3000, () => page.eval(`(${STOP_STATE(RUN_STOP)} || {}).stop === 'none'`));
  const stillLogging = await page.eval(`${SESSION}.dataset.logging !== undefined`);
  // One instrument's own: on meter 2's back, set during its log, then Cancel. C1: the run's Stop time panel is closed
  // first (its own button): with the rail the run bar starts 60 px further right, and the open panel lies over meter 2's Details.
  await page.eval(`(() => { const p = ${RUN_STOP}.closest('[role="group"][id]'); const b = p !== null ? document.querySelector('[aria-controls="' + p.id + '"]') : null; if (b !== null && !p.hidden) b.click(); })()`);
  await sleep(200);
  await page.click(IN(1, '[data-act="flip"]'));
  await until('meter 2 back', 3000, () => page.eval(`${STOP_OF(CARD(1))} !== null`));
  await setStop(page, STOP_OF(CARD(1)), 'after', '0:10');
  await until('meter 2 stop set', 3000, () => page.eval(`(${STOP_STATE(STOP_OF(CARD(1)))} || {}).stop === 'set'`));
  const own = await page.eval(STOP_STATE(STOP_OF(CARD(1))));
  // BL531: meter 2's own stop on its front's line in the bench view (its card turned to the front first, so no
  // inspector lies over the fronts), and on the phone's log strip; then back to the cards and its back.
  await page.click(IN(1, '[data-act="flip"]'));
  await until('meter 2 front', 3000, () => page.eval(`${STOP_OF(CARD(1))} === null`));
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="bench"]')`);
  await until('the bench view', 4000, () => page.eval(`document.querySelector('[data-testid="bench-deck"]') !== null`));
  await until('a front\'s stop tag', 3000, () => page.eval(`${TAGS('document')}.length > 1`)).catch(() => {});
  const fronts = await page.eval(TAGS(`document.querySelector('[data-testid="bench-deck"]')`));
  await page.size(390, 844, true);
  await sleep(500);
  // One front at a time on a phone: meter 2's tab.
  if (fronts.length === 1) await page.eval(`(() => { const b = document.getElementById(${JSON.stringify(`bench-deck-tab-${fronts[0].key}`)}); if (b) b.click(); return 1; })()`);
  await sleep(300);
  const phoneTags = await page.eval(`({ deck: ${TAGS(`document.querySelector('[data-testid="bench-deck"]')`)}, strip: ${TAGS(STRIP)}, scroll: document.documentElement.scrollWidth, inner: innerWidth, stripH: Math.round(${STRIP}.getBoundingClientRect().height) })`);
  await shot('m2-bl531-phone');
  await page.size(1280, 900);
  await page.click(`document.querySelector('[data-act="page-view"] [data-view="cards"]')`);
  await until('the cards', 4000, () => page.eval(`${PANELS}.length === 4`));
  await sleep(300);
  if (await page.eval(`${STOP_OF(CARD(1))} === null`)) await page.click(IN(1, '[data-act="flip"]'));
  await until('meter 2 back again', 3000, () => page.eval(`${STOP_OF(CARD(1))} !== null`));
  await page.click(`${STOP_OF(CARD(1))}.querySelector('[data-act="stop-cancel"]')`);
  await until('meter 2 stop cancelled', 3000, () => page.eval(`(${STOP_STATE(STOP_OF(CARD(1)))} || {}).stop === 'none'`));
  await page.click(IN(1, '[data-act="flip"]'));
  await setStop(page, RUN_STOP, 'after', '0:30');
  await until('set again', 3000, () => page.eval(`(${STOP_STATE(RUN_STOP)} || {}).stop === 'set'`));
  const kept = await page.eval(`sessionStorage.getItem('bench.stopTimes')`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await boot(page);
  await until('the dropped stop time said', 8000, () => page.eval(`${DROPPED} !== null`)).catch(() => {});
  const dropped = await page.eval(DROPPED);
  if (dropped !== null) await page.click(`document.querySelector('[data-act="stop-dropped-ok"]')`);
  await sleep(200);
  const gone = await page.eval(`${DROPPED} === null && sessionStorage.getItem('bench.stopTimes') === null`);
  check('t8 during a run a stop time is set at once and Cancel takes it back (the run and one instrument); after a reload the page says it was dropped',
    live.stop === 'set' && live.left >= 1790 && live.left <= 1800 && stillLogging && own.stop === 'set' && /Stops in 0:0\d:\d\d/.test(own.said)
    && kept !== null && dropped !== null && /reloaded before the stop time you set/.test(dropped) && gone,
    `"${live.said}" then Cancel, still logging ${stillLogging}; meter 2's own "${own.said}"; kept ${kept}; after the reload "${(dropped ?? 'nothing said').slice(0, 90)}…", OK → ${gone ? 'gone' : 'still there'}`);

  const tagOk = (list, scope, lo, hi) => list.length === 1 && list[0].scope === scope && list[0].left >= lo && list[0].left <= hi && !list[0].past;
  check('t9 BL531: the time left is on the phone\'s log strip (the run\'s, then the next instrument\'s) and on the logging front\'s line in the bench view, also at 390 px, where the strip stays one line',
    tagOk(stripRun, 'run', 50, 60) && stripRun[0].mark && /^0:00:\d\d$/.test(stripRun[0].text) && /^Stops in 0:00:\d\d/.test(stripRun[0].all) && tagOk(fronts, 'inst', 590, 600) && /^Stops in 0:0\d:\d\d$/.test(fronts[0].text)
    && tagOk(phoneTags.deck, 'inst', 585, 600) && tagOk(phoneTags.strip, 'inst', 585, 600) && /^0:0\d:\d\d$/.test(phoneTags.strip[0].text) && /^Next stop in 0:0\d:\d\d.*HMC8012 SIM0002 stops at /.test(phoneTags.strip[0].all) && phoneTags.scroll <= phoneTags.inner && phoneTags.stripH <= 72,
    `strip during t4 ${JSON.stringify(stripRun)}; fronts ${JSON.stringify(fronts)}; at 390 px ${JSON.stringify(phoneTags)}`);

  // ---- t10: BL553 "only when it changes" on supply 1 (the simulated readback is steady): the size says it is an upper bound and
  // the note says what a gap means; a log of 75 s writes its first row, a keep-alive row about 60 s later and the closing row -----
  await until('supply 1 live', 8000, () => page.eval(`(${SIZES})[2] > 0`)).catch(() => {});
  if (await page.eval(`${IN(2, '[data-testid="bench-plan"]')} === null`)) await page.click(IN(2, '[data-act="flip"]'));
  await until('supply 1 back', 3000, () => page.eval(`${IN(2, '[data-testid="bench-plan"]')} !== null`));
  const optionText = await page.eval(`[...${IN(2, '[data-field="mode"]')}.options].filter((o) => o.value !== '').map((o) => o.value + '=' + o.textContent).join('; ')`);
  await pickPlan(page, PLAN_OF(2), 'every-hmc-chg');
  await until('on change chosen', 3000, () => page.eval(`${IN(2, '[data-testid="bench-plan"]')}.dataset.plan === 'every-hmc-chg'`));
  await sleep(300);
  const chgControl = await page.eval(`(() => { const c = ${IN(2, '[data-field="changes"]')}; const l = c ? c.closest('label') : null; return { checked: c ? c.checked : null, label: l ? l.textContent : '', h: l ? Math.round(l.getBoundingClientRect().height) : 0 }; })()`);
  const chgBack = await page.eval(`(() => { const s = ${IN(2, '[data-testid="bench-plan-size"]')}; const n = ${IN(2, '[data-said="changes"]')}; return { upper: s !== null && s.dataset.upper !== undefined, size: s ? s.textContent : '', note: n ? n.textContent : '' }; })()`);
  const chgAll = await page.eval(`(() => { const s = ${SESSION}.querySelector('[data-testid="bench-size-all"]'); return s ? { upper: s.dataset.upper !== undefined, text: s.textContent } : null; })()`);
  await page.click(IN(2, '[data-act="flip"]'));
  await until('supply 1 front', 3000, () => page.eval(`(${button(CARD(2), 'Start logging')}) !== undefined`));
  const chgFront = await page.eval(`(() => { const s = ${IN(2, '[data-testid="bench-size"]')}; return s ? { upper: s.dataset.upper !== undefined, text: s.textContent } : null; })()`);
  await page.click(button(CARD(2), 'Start logging'));
  await until('supply 1 logging', 5000, () => page.eval(`${CARD(2)}.dataset.logging !== undefined`));
  const chgT0 = Date.now();
  await sleep(75_000);
  await page.click(IN(2, '[data-act="stop"]'));
  if (await page.eval(`${IN(2, '[data-act="stop-yes"]')} !== null`)) await page.click(IN(2, '[data-act="stop-yes"]'));
  await until('supply 1 stopped', 5000, () => page.eval(`${CARD(2)}.dataset.logging === undefined`));
  const chgMs = Date.now() - chgT0;
  await until('its file finished', 8000, async () => (await page.eval(READ_FILES)).filter((f) => !f.recovered).every((f) => f.state === 'ready'), 100).catch(() => {});
  const supplyFiles = (await page.eval(READ_FILES)).filter((f) => !f.recovered && f.name.includes(panels[2].serial) && /\.CSV$/.test(f.name));
  const nOf = (f) => Number((/_(\d+)\.CSV$/.exec(f.name) || [0, 0])[1]);
  const chgFile = supplyFiles.sort((x, y) => nOf(y) - nOf(x))[0];
  const chgText = chgFile === undefined ? '' : await download(page, chgFile.name);
  const tod = (l) => { const m = /(\d{2}):(\d{2}):(\d{2}):(\d{3})$/.exec(l); return ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]); };
  const chgRows = chgText.split('\r\n').filter((l) => /;\d{2}:\d{2}:\d{2}:\d{3}$/.test(l));
  const gaps = chgRows.slice(1).map((l, i) => tod(l) - tod(chgRows[i]));
  const keepGap = gaps.some((g) => g >= 58_000 && g <= 61_500);
  check('t10 BL553, L2: "Only when it changes" is a tick box under the logging mode; its size an hour says "at most" (the card, its back and Start all) with a note on gaps; supply 1\'s steady readings over 75 s give a first row, a keep-alive row about 60 s later and the closing row, far fewer rows than its polls',
    optionText === 'every=Every reading; interval=One reading every 10 s; mean=Mean over 10 s' && chgControl.checked === true && chgControl.label === 'Only when it changes' && chgBack.upper && /^at most/.test(chgBack.size) && /at least every minute/.test(chgBack.note)
    && chgAll !== null && chgAll.upper && /at most/.test(chgAll.text) && chgFront !== null && chgFront.upper
    && /#Logged By;Instrument control, MEAS polled, PC clock, a row only when the reading changes and at least every 60 s/.test(chgText)
    && chgRows.length >= 3 && chgRows.length <= 8 && chgRows.length < chgMs / 1000 / 5 && keepGap && gaps.every((g) => g <= 61_500),
    `modes "${optionText}"; tick box ${JSON.stringify(chgControl)}; back "${chgBack.size}" (upper ${chgBack.upper}), note "${chgBack.note.slice(0, 60)}…"; Start all ${JSON.stringify(chgAll)}; front ${JSON.stringify(chgFront)}; ${chgFile ? chgFile.name : 'no file'}: ${chgRows.length} rows in ${(chgMs / 1000).toFixed(1)} s, gaps ${gaps.map((g) => (g / 1000).toFixed(1)).join(' / ')} s`);

  // ---- t11: L2 "One reading every 5 s" on meter 1: the mode's controls, the card's note, rows 5 s apart ------------------------
  if (await page.eval(`${PLAN_OF(0)} === null`)) await page.click(IN(0, '[data-act="flip"]'));
  await until('meter 1 back', 3000, () => page.eval(`${PLAN_OF(0)} !== null`));
  await pickPlan(page, PLAN_OF(0), 'interval-5-hmc');
  await until('every 5 s chosen', 3000, () => page.eval(`${PLAN_OF(0)}.dataset.plan === 'interval-5-hmc'`));
  const CONTROL = `(() => { const p = ${PLAN_OF(0)}; const g = p.querySelector('[data-plan]'); const q = (f) => p.querySelector('[data-field="' + f + '"]');
    const hs = [q('mode'), q('seconds'), ...p.querySelectorAll('[data-field="format"]'), q('changes')].map((e) => e ? Math.round((e.closest('label') || e).getBoundingClientRect().height) : 0);
    const said = (k) => { const e = p.querySelector('[data-said="' + k + '"]'); return e ? e.textContent : ''; };
    return { plan: g ? g.dataset.plan : null, mode: q('mode').selectedOptions[0].textContent, secs: q('seconds') ? q('seconds').value : null, fmt: [...p.querySelectorAll('[data-field="format"]')].filter((r) => r.checked).map((r) => r.value).join(), hint: said('mode'), fixed: said('format-fixed'), heights: hs, scroll: document.documentElement.scrollWidth, inner: innerWidth }; })()`;
  const ctl = await page.eval(CONTROL);
  // A text that is not 0.5–3600 s in steps of 0.5 is refused in place and not applied.
  await page.eval(SET(`${PLAN_OF(0)}.querySelector('[data-field="seconds"]')`, '0.3'));
  await sleep(200);
  const refused = await page.eval(`(() => { const e = ${PLAN_OF(0)}.querySelector('[data-said="seconds-bad"]'); return { said: e ? e.textContent : '', plan: ${PLAN_OF(0)}.dataset.plan, invalid: ${PLAN_OF(0)}.querySelector('[data-field="seconds"]').getAttribute('aria-invalid') }; })()`);
  await page.eval(SET(`${PLAN_OF(0)}.querySelector('[data-field="seconds"]')`, '5'));
  await sleep(200);
  // The mean's format is shown fixed, with why; then back to every 5 s.
  await page.eval(SET(`${PLAN_OF(0)}.querySelector('[data-field="mode"]')`, 'mean'));
  await sleep(200);
  const meanCtl = await page.eval(CONTROL);
  await pickPlan(page, PLAN_OF(0), 'interval-5-hmc');
  await page.eval(`${PLAN_OF(0)}.scrollIntoView(); 1`);
  await shot('l2-plan-desktop');
  await page.size(390, 844, true);
  await sleep(500);
  await page.eval(`${PLAN_OF(0)}.scrollIntoView(); 1`);
  await sleep(300);
  const phoneCtl = await page.eval(CONTROL);
  await shot('l2-plan-phone');
  await page.size(1280, 900);
  await sleep(300);
  await page.click(IN(0, '[data-act="flip"]'));
  await until('meter 1 front', 3000, () => page.eval(`(${button(CARD(0), 'Start logging')}) !== undefined`));
  await page.click(button(CARD(0), 'Start logging'));
  await until('meter 1 logging', 5000, () => page.eval(`${CARD(0)}.dataset.logging !== undefined`));
  await until('the card\'s note', 3000, () => page.eval(`${IN(0, '[data-said="paced"]')} !== null`)).catch(() => {});
  const paced = await page.eval(`(() => { const e = ${IN(0, '[data-said="paced"]')}; return e ? e.textContent : null; })()`);
  await sleep(23_000);
  await page.click(IN(0, '[data-act="stop"]'));
  if (await page.eval(`${IN(0, '[data-act="stop-yes"]')} !== null`)) await page.click(IN(0, '[data-act="stop-yes"]'));
  await until('meter 1 stopped', 5000, () => page.eval(`${CARD(0)}.dataset.logging === undefined`));
  const pacedAfter = await page.eval(`${IN(0, '[data-said="paced"]')} !== null`);
  await until('its file finished', 8000, async () => (await page.eval(READ_FILES)).filter((f) => !f.recovered).every((f) => f.state === 'ready'), 100).catch(() => {});
  const ivFile = (await page.eval(READ_FILES)).filter((f) => !f.recovered && f.name.includes(panels[0].serial) && /_\d+\.CSV$/.test(f.name)).sort((x, y) => nOf(y) - nOf(x))[0];
  const ivText = ivFile === undefined ? '' : await download(page, ivFile.name);
  const ivRows = ivText.split('\r\n').filter((l) => /;\d{2}:\d{2}:\d{2}:\d{3}$/.test(l));
  const ivGaps = ivRows.slice(1).map((l, i) => tod(l) - tod(ivRows[i]));
  check('t11 L2: "One reading every 5 s" as a logging mode with its seconds, the format and the tick box under it (a wrong seconds text refused in place; a mean\'s format shown fixed with why; 44 px at 390 px); while it logs the card says its value updates every 5 s; the file has a row about every 5 s',
    ctl.plan === 'interval-5-hmc' && ctl.mode === 'One reading every 5 s' && ctl.secs === '5' && ctl.fmt === 'hmc' && /once every 5 s/.test(ctl.hint)
    && /0\.5 to 3600/.test(refused.said) && refused.plan === 'interval-5-hmc' && refused.invalid === 'true'
    && meanCtl.mode === 'Mean over 5 s' && meanCtl.fmt === '' && /no room for/.test(meanCtl.fixed)
    && phoneCtl.heights.every((h) => h >= 44) && phoneCtl.scroll <= phoneCtl.inner
    && paced === 'Updates every 5 s while it logs' && !pacedAfter
    && /#Logging Interval\[s\];5\.000/.test(ivText) && /FETC\? every 5 s/.test(ivText) && ivRows.length >= 4 && ivRows.length <= 6 && ivGaps.every((g) => g >= 4_500 && g <= 5_500),
    `control ${JSON.stringify(ctl)}; "0.3" → ${JSON.stringify(refused)}; mean ${JSON.stringify({ mode: meanCtl.mode, fixed: meanCtl.fixed.slice(0, 50) })}; 390 px heights ${phoneCtl.heights.join('/')} scroll ${phoneCtl.scroll} of ${phoneCtl.inner}; card "${paced}", after the stop ${pacedAfter ? 'still' : 'gone'}; ${ivFile ? ivFile.name : 'no file'}: ${ivRows.length} rows, gaps ${ivGaps.map((g) => (g / 1000).toFixed(2)).join(' / ')} s`);

  await page.eval(`localStorage.removeItem('bench.settings'); 1`);
}
