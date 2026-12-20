// K16 (docs/inl-dnl/backlog-sweep.md; BL250, BL259, BL254, BL428, BL260, BL411, BL441), run by ui.mjs after the areas
// they belong to:
// - area overview: the Sweep's value axes fitted to a zoomed span and Show ▾'s toggle back (BL254); a visit split, two
//   merged and an edge moved with Alt on a lane, and S, M and ] with a visit picked, each one undo entry (BL259).
// - area shell: a file's row dragged to another log's card, and moved by keys (Space, ↑/↓, Enter; Esc cancels), each
//   one undo entry, the focus kept on the moved row (BL250); the Sweep is a lazy part with its wait in its place.
// - area tables: a generated log with an edge off the schedule and a non-monotonic code: both chips on the status line
//   lead to their places (the Visits tab with the Sweep zoomed in; the Levels tab with the code picked) (BL260).
// - area plotview: a phone (390 × 844, touch) through CDP touch events: a pinch keeps the value under the fingers'
//   midpoint, a double tap fits, one finger pans with the Pan tool and boxes with the Zoom box tool (BL428).
// - area a11y: the key map in Norwegian has every row in Norwegian, and axe finds no serious or critical violation on
//   the page and the key map in Norwegian (BL411; the focus check is in ui-a11y-keys.mjs).
// - area bjs: check-bjs.mjs's per-module split of a chunk from its source map, on a known map (BL441).
// Saves k16-sweep-<theme>.png and k16-logs-<theme>.png (1 000 × 700, Light and Dark).
import { existsSync, readFileSync } from 'node:fs';
import { bytesPerSource } from './check-bjs.mjs';
import { showSweep, waitOverview } from './ui-overview.mjs';
import { fitted, mainOf, panel, panelsOf, pxOf, ready, until, GAP, dom } from './ui-plotview.mjs';
import { tablesState, tablesUntil } from './ui-tables.mjs';
import { AXE_PATH, axeScan, openThemed } from './ui-a11y.mjs';

/** The Sweep as drawn: view, lanes' value ranges and bands (reference clock), the layout, the edits made. */
const ov = (page) =>
  page.evaluate(() => {
    const o = document.querySelector('[data-testid=inl-overview]');
    const w = window.__inlOverview;
    const c = document.querySelector('[data-testid=inl-overview-canvas]');
    if (!o || !w || !c) return null;
    const r = c.getBoundingClientRect();
    return {
      rect: { x: r.left, y: r.top }, from: +o.dataset.from, to: +o.dataset.to, fitted: o.dataset.fitted, edits: +(o.dataset.edits ?? 0),
      bands: (o.dataset.bands ?? '').split(',').map(Number),
      L: { plotX: w.layout.plotX, plotW: w.layout.plotW, lanes: w.layout.lanes.map((b) => ({ y: b.plotY, h: b.plotH })) },
      lanes: w.lanes.map((l) => ({ lo: l.lo, hi: l.hi, s: l.bands ? Array.from(l.bands.startMs) : [], e: l.bands ? Array.from(l.bands.endMs) : [] })),
      undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '',
    };
  });

async function ovUntil(page, pred, ms = 10000) {
  const t0 = Date.now();
  let g = null;
  while (Date.now() - t0 < ms) {
    g = await ov(page);
    const busy = await page.evaluate(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false');
    if (g && !busy && pred(g)) return g;
    await page.waitForTimeout(80);
  }
  return null;
}

/** Page x of a reference time on the Sweep, and page y of a lane's middle. */
const xAt = (g, t) => g.rect.x + g.L.plotX + ((t - g.from) / (g.to - g.from)) * g.L.plotW;
const yAt = (g, k) => g.rect.y + g.L.lanes[k].y + g.L.lanes[k].h / 2;

/** A visit i of lane 0 about a third into the log (inside a long run of the example) whose next visit touches it. */
function middleVisit(g) {
  const l = g.lanes[0];
  const at = Math.floor(l.s.length * 0.35);
  for (let d = 0; d < l.s.length / 2; d++) {
    for (const i of [at + d, at - d]) {
      if (i > 0 && i + 1 < l.s.length && l.s[i + 1] - l.e[i] < (l.e[i] - l.s[i]) * 0.2) return i;
    }
  }
  return -1;
}

async function ctrlWheel(page, x, y, dy) {
  await page.mouse.move(x, y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, dy);
  await page.keyboard.up('Control');
}

/** Zooms in about visit i of lane 0 until it is at least `px` wide; the Sweep then. */
async function zoomToVisit(page, i, px = 160) {
  let g = await ov(page);
  for (let k = 0; k < 24 && g; k++) {
    const l = g.lanes[0];
    const w = xAt(g, l.e[i]) - xAt(g, l.s[i]);
    if (w >= px) break;
    await ctrlWheel(page, xAt(g, (l.s[i] + l.e[i]) / 2), yAt(g, 0), -300);
    await page.waitForTimeout(120);
    g = await ov(page);
  }
  await page.mouse.move(2, 2);
  await page.waitForTimeout(200);
  return ov(page);
}

async function altClick(page, x, y) {
  await page.keyboard.down('Alt');
  await page.mouse.click(x, y);
  await page.keyboard.up('Alt');
}

/** BL254 and BL259 on the example's Sweep. */
export async function k16Overview(browser, base, flags, h) {
  const { ok, openPage, waitSummary, OUT, join } = h;
  console.log('\n=== K16: the Sweep (BL254 value axes fitted to the view, BL259 visit edits on the lanes)');
  const o = await openPage(browser, base);
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  await showSweep(page);
  await waitOverview(page, 2);
  const whole = await ovUntil(page, (g) => g.lanes.length === 2 && g.lanes[0].s.length > 4);
  ok(!!whole && whole.fitted === '0', 'BL254: the whole span keeps each lane\'s whole range', JSON.stringify(whole && { fitted: whole.fitted, lo: whole.lanes[0].lo, hi: whole.lanes[0].hi }));
  if (!whole) {
    await o.context.close();
    return;
  }
  const i = middleVisit(whole);
  // BL254: zoomed in, the value axis spans the readings shown; Show ▾'s box turns it back to the whole log's range.
  let g = await zoomToVisit(page, i, 160);
  const r0 = whole.lanes[0].hi - whole.lanes[0].lo;
  const r1 = g ? g.lanes[0].hi - g.lanes[0].lo : NaN;
  ok(!!g && g.fitted === '1' && r1 < r0 * 0.5, 'BL254: zoomed in, each lane\'s value axis spans the readings shown', `range ${r0.toPrecision(4)} → ${r1.toPrecision(4)} V, view ${((g?.to - g?.from) / 1000).toFixed(0)} s`);
  await page.click('[data-testid=inl-chart-show]');
  const box = page.locator('[data-testid=inl-ov-fit-values]');
  const shown = await box.isVisible().catch(() => false);
  if (shown) await box.uncheck();
  const g2 = await ovUntil(page, (q) => q.fitted === '0', 4000);
  ok(shown && !!g2 && Math.abs(g2.lanes[0].lo - whole.lanes[0].lo) < 1e-12 && Math.abs(g2.lanes[0].hi - whole.lanes[0].hi) < 1e-12 && Math.abs(g2.from - g.from) < 1, 'BL254: Show ▾ "Values fitted to the view" off gives the whole log\'s range back, the view kept', JSON.stringify(g2 && { lo: g2.lanes[0].lo, hi: g2.lanes[0].hi }));
  if (shown) await box.check();
  const g3 = await ovUntil(page, (q) => q.fitted === '1', 4000);
  ok(!!g3, 'BL254: and on again fits them');
  await page.keyboard.press('Escape');

  // BL259: Alt+click in a visit splits it; Alt+click on an edge merges; Alt+drag of an edge moves it; each one undo entry.
  g = await ov(page);
  const n0 = g.bands[0];
  const l0 = g.lanes[0];
  const cx = xAt(g, (l0.s[i] + l0.e[i]) / 2);
  await altClick(page, cx, yAt(g, 0));
  let r = await ovUntil(page, (q) => q.bands[0] === n0 + 1);
  ok(!!r && /Split/.test(r.undo), 'BL259: Alt+click in a visit splits it there (one more visit, one undo entry)', r ? `${n0} → ${r.bands[0]} visits; "${r.undo}"` : `still ${(await ov(page))?.bands[0]}`);
  await page.keyboard.press('Control+z');
  r = await ovUntil(page, (q) => q.bands[0] === n0);
  ok(!!r, 'BL259: undo takes the split back');
  g = await ov(page);
  const ex = (xAt(g, g.lanes[0].e[i]) + xAt(g, g.lanes[0].s[i + 1])) / 2;
  await altClick(page, ex, yAt(g, 0));
  r = await ovUntil(page, (q) => q.bands[0] === n0 - 1);
  ok(!!r && /Merge/.test(r.undo), 'BL259: Alt+click on the edge between two visits merges them', r ? `${n0} → ${r.bands[0]}; "${r.undo}"` : 'no change');
  await page.keyboard.press('Control+z');
  r = await ovUntil(page, (q) => q.bands[0] === n0);
  g = r ?? (await ov(page));
  const e0 = g.lanes[0].e[i];
  const target = g.lanes[0].s[i + 1] + 0.4 * (g.lanes[0].e[i + 1] - g.lanes[0].s[i + 1]);
  await page.mouse.move(ex, yAt(g, 0));
  await page.keyboard.down('Alt');
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(ex + ((xAt(g, target) - ex) * k) / 8, yAt(g, 0));
  await page.mouse.up();
  await page.keyboard.up('Alt');
  const tol = 0.08 * (g.lanes[0].e[i + 1] - g.lanes[0].s[i + 1]) + 2500;
  r = await ovUntil(page, (q) => q.bands[0] === n0 && Math.abs(q.lanes[0].e[i] - target) < tol);
  ok(!!r && /Move the end/.test(r.undo), 'BL259: Alt+drag of an edge moves it to the release (as many visits, one undo entry)', r ? `edge ${((r.lanes[0].e[i] - e0) / 1000).toFixed(1)} s later (asked ${((target - e0) / 1000).toFixed(1)} s); "${r.undo}"` : 'not moved');
  await page.keyboard.press('Control+z');
  r = await ovUntil(page, (q) => Math.abs(q.lanes[0].e[i] - e0) < 1);
  ok(!!r, 'BL259: undo puts the edge back');

  // The keys with a visit picked: S splits it, M merges it with the next, ] moves its end later.
  g = await ov(page);
  await page.mouse.click(xAt(g, (g.lanes[0].s[i] + g.lanes[0].e[i]) / 2), yAt(g, 0));
  await page.waitForFunction(() => !!document.querySelector('[data-testid=inl-pick]'), null, { timeout: 4000 }).catch(() => {});
  await page.focus('[data-testid=inl-overview-canvas]');
  const keyed = [];
  for (const [key, want, label] of [['s', (q) => q.bands[0] === n0 + 1, 'S'], ['m', (q) => q.bands[0] === n0 - 1, 'M'], [']', (q) => q.bands[0] === n0 && q.lanes[0].e[i] > e0 + 500, ']']]) {
    await page.keyboard.press(key);
    const q = await ovUntil(page, want, 6000);
    keyed.push(`${label} ${q ? 'ok' : 'no'}${q ? ` "${q.undo}"` : ''}`);
    await page.keyboard.press('Control+z');
    await ovUntil(page, (x) => x.bands[0] === n0 && Math.abs(x.lanes[0].e[i] - e0) < 1, 6000);
    await page.focus('[data-testid=inl-overview-canvas]');
  }
  ok(keyed.every((k) => / ok /.test(`${k} `)), 'BL259: with a visit picked, S splits it, M merges it with the next and ] moves its end, each undone by Ctrl+Z', keyed.join('; '));
  const after = await ov(page);
  ok(after && after.edits === 0 && after.bands[0] === n0, 'BL259: after the undos no visit edit is left', JSON.stringify(after && { edits: after.edits, visits: after.bands[0] }));
  ok(o.rec.errors.length === 0, 'K16 Sweep: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // Light and Dark, 1 000 px wide: the Sweep zoomed with Show ▾ open.
  for (const theme of ['light', 'dark']) {
    const t = await openThemed(h, browser, base, theme, '', { viewport: { width: 1000, height: 700 } });
    await t.page.click('[data-testid=inl-start-example]');
    await waitSummary(t.page, { logs: 2, chip: false });
    await showSweep(t.page);
    await waitOverview(t.page, 2);
    const q = await ovUntil(t.page, (x) => x.lanes.length === 2);
    if (q) await zoomToVisit(t.page, middleVisit(q), 60);
    await t.page.click('[data-testid=inl-chart-show]');
    await t.page.waitForTimeout(250);
    await t.page.screenshot({ path: join(OUT, `k16-sweep-${theme}.png`) });
    await t.context.close();
  }
  console.log(`  wrote ${join(OUT, 'k16-sweep-light.png')} and -dark.png`);
}

/** The cards' parts per log name. */
const partsOf = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=inl-log]')].map((l) => [l.dataset.name, [...l.querySelectorAll('[data-testid=inl-part]')].map((p) => p.dataset.part)])));
async function partsUntil(page, pred, ms = 10000) {
  const t0 = Date.now();
  let p = null;
  while (Date.now() - t0 < ms) {
    p = await partsOf(page);
    if (pred(p)) return p;
    await page.waitForTimeout(80);
  }
  return null;
}

/** BL250 on the example's Logs panel, and the Sweep's part. */
export async function k16Logs(browser, base, flags, h) {
  const { ok, openPage, waitSummary, OUT, join } = h;
  console.log('\n=== K16: moving a file between logs (BL250) and the Sweep\'s part');
  // The Sweep is a part of its own: with each part slowed, its wait shows in its place, then the Sweep.
  const s = await openPage(browser, base, {}, '?inlSlowParts=1500');
  await s.page.click('[data-testid=inl-start-example]');
  const waitSeen = await s.page.waitForSelector('[data-testid=inl-sweep] [data-testid=inl-part-loading][data-part=sweep]', { timeout: 20000 }).then(() => true, () => false);
  await s.page.waitForTimeout(400);
  const text = await s.page.locator('[data-testid=inl-sweep] [data-testid=inl-part-loading]').textContent({ timeout: 3000 }).catch(() => '');
  const came = await s.page.waitForSelector('[data-testid=inl-overview]', { state: 'attached', timeout: 20000 }).then(() => true, () => false);
  ok(waitSeen && /Sweep/.test(text) && came, 'the Sweep loads as a part of its own: its wait in its place ("Loading the Sweep…" after 150 ms), then the Sweep', `wait ${waitSeen} "${text}", Sweep ${came}`);
  await s.context.close();

  const o = await openPage(browser, base);
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  const p0 = await partsOf(page);
  const [A, B] = Object.keys(p0);
  ok(p0[A]?.length >= 2 && p0[B]?.length >= 1, 'BL250: the example has two logs, the first with two files', JSON.stringify(p0));
  const file = p0[A][1];
  const src = page.locator(`[data-testid=inl-log][data-name="${A}"] [data-testid=inl-part][data-part="${file}"]`);
  const dst = page.locator(`[data-testid=inl-log][data-name="${B}"] [data-testid=inl-log-name]`);
  await src.dragTo(dst);
  let p = await partsUntil(page, (q) => q[B]?.includes(file) && !q[A]?.includes(file));
  const undo1 = await page.getAttribute('[data-testid=inl-undo]', 'title');
  ok(!!p && new RegExp(file.replace('.', '\\.')).test(undo1), `BL250: a file's row dragged to another log's card moves it there (one undo entry)`, p ? `${JSON.stringify(p)}; "${undo1}"` : JSON.stringify(await partsOf(page)));
  await page.keyboard.press('Control+z');
  p = await partsUntil(page, (q) => JSON.stringify(q) === JSON.stringify(p0));
  ok(!!p, 'BL250: undo puts the file back');

  // Keys: Space picks the file up, ↓ chooses the log, Enter moves it; the focus stays on the moved row.
  const grab = `[data-testid=inl-log][data-name="${A}"] [data-testid=inl-part][data-part="${file}"] [data-testid=inl-part-grab]`;
  await page.focus(grab);
  await page.keyboard.press(' ');
  const note = await page.locator('[data-testid=inl-part-moving]').textContent({ timeout: 3000 }).catch(() => '');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  p = await partsUntil(page, (q) => q[B]?.includes(file));
  await page.waitForTimeout(300);
  const focus = await page.evaluate(() => ({ tid: document.activeElement?.dataset.testid, log: document.activeElement?.closest('[data-testid=inl-log]')?.dataset.name, part: document.activeElement?.closest('[data-testid=inl-part]')?.dataset.part }));
  ok(!!p && note.includes(file) && note.includes(B) && focus.tid === 'inl-part-grab' && focus.log === B && focus.part === file, 'BL250: Space picks a file up (a note says where it goes), ↓ chooses the log, Enter moves it and the focus stays on its row', `"${note}"; focus ${JSON.stringify(focus)}`);
  // Light and Dark, 1 000 px wide: a key move under way.
  await page.keyboard.press('Control+z');
  await partsUntil(page, (q) => JSON.stringify(q) === JSON.stringify(p0));
  await page.focus(grab);
  await page.keyboard.press(' ');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const after = await partsOf(page);
  const noteGone = (await page.locator('[data-testid=inl-part-moving]').count()) === 0;
  ok(noteGone && JSON.stringify(after) === JSON.stringify(p0), 'BL250: Esc puts the picked file down where it was', JSON.stringify(after));
  ok(o.rec.errors.length === 0, 'BL250: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
  for (const theme of ['light', 'dark']) {
    // 1 280 wide so the Logs panel is beside the stage; the left 1 000 px saved.
    const t = await openThemed(h, browser, base, theme, '', { viewport: { width: 1280, height: 760 } });
    await t.page.click('[data-testid=inl-start-example]');
    await waitSummary(t.page, { logs: 2, chip: false });
    await t.page.focus(grab).catch(() => {});
    await t.page.keyboard.press(' ');
    await t.page.keyboard.press('ArrowDown');
    await t.page.waitForTimeout(200);
    await t.page.screenshot({ path: join(OUT, `k16-logs-${theme}.png`), clip: { x: 0, y: 0, width: 1000, height: 760 } });
    await t.context.close();
  }
  console.log(`  wrote ${join(OUT, 'k16-logs-light.png')} and -dark.png`);
}

// ── BL260: a log with an edge off the schedule and a non-monotonic code ───────────────────────────────────────────
const pad = (n, w = 2) => String(n).padStart(w, '0');
function clock(ms, withMs) {
  const d = new Date(ms);
  const s = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return withMs ? `${s}:${pad(d.getMilliseconds(), 3)}` : s;
}

/**
 * An HMC8012 log: 32 codes up twice, 40 one-second readings a code; code 12 sits 0.3 LSB below code 11 (non-monotonic),
 * and in the second run code 9 stays 20 s longer and code 10 20 s shorter, so the edge 9 → 10 is half a period off the
 * schedule. Noise 20 µV, a fixed seed.
 */
export function offScheduleCsv() {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const lsb = 0.1;
  const level = (c) => -1.6 + c * lsb + (c === 12 ? -1.3 * lsb : 0);
  const vals = [];
  for (let run = 0; run < 2; run++) {
    for (let c = 0; c < 32; c++) {
      const n = run === 1 && c === 9 ? 60 : run === 1 && c === 10 ? 20 : 40;
      for (let k = 0; k < n; k++) vals.push(level(c) + 20e-6 * gauss());
    }
  }
  const start = new Date(2026, 11, 1, 10, 0, 0, 0).getTime();
  const d = new Date(start);
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const head =
    '"Rohde&Schwarz HMC8012 -Log-File"\n' + `"Date:"; ${date}\n` + `"Start Time:"; ${clock(start, false)}\n` + `"Stop Time:"; ${clock(start + (vals.length - 1) * 1000, false)}\n` +
    '\n"Measurement Settings:"\n#ADC Rate;Slow\r\n#AC Filter;------\r\n#Input Imp.;10M\r\n' +
    '\n\n"Logging Settings:"\n#Mode;Unlimited\r\n#Logging Interval[s];1.000\r\n#Specified Logging Count;------\r\n#Specified Logging Time[s];------\r\n' +
    `\n"Actual Count:";${String(vals.length).padEnd(14)};\n\n\n"DCV[V];Flag;Timestamp";\n`;
  return head + vals.map((v, k) => `${v.toFixed(6)};;${clock(start + k * 1000, true)}`).join('\n');
}

export async function k16Tables(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles } = h;
  console.log('\n=== K16: a log with an edge off the schedule and a non-monotonic code (BL260)');
  const o = await openPage(browser, base);
  const page = o.page;
  await dropFiles(page, [{ name: 'K0.CSV', b64: Buffer.from(offScheduleCsv()).toString('base64') }]);
  await waitSummary(page, { logs: 1, chip: false });
  const s0 = await tablesState(page);
  const kinds = s0.warns.map((w) => w.kind);
  ok(kinds.includes('offSchedule') && kinds.includes('nonmono'), 'BL260: the generated log has the off-schedule and the non-monotonic chips', s0.warns.map((w) => `${w.kind}: ${w.text}`).join(' | '));
  await showSweep(page);
  await page.click('[data-testid=inl-fit]').catch(() => {});
  for (const kind of ['offSchedule', 'nonmono']) {
    const k = (await tablesState(page)).warns.findIndex((w) => w.kind === kind);
    if (k < 0) continue;
    const code = /code (\d+)/.exec((await tablesState(page)).warns[k].text)?.[1] ?? '';
    const before = await tablesState(page);
    const hidden = await page.evaluate((k) => document.querySelectorAll('[data-testid=inl-warn]')[k]?.hasAttribute('data-over'), k);
    if (hidden) {
      if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
      await page.click('[data-testid=inl-dock-tab-notes]');
      await page.click(`[data-testid=inl-note-warn] >> nth=${k}`);
    } else await page.click(`[data-testid=inl-warn] >> nth=${k}`);
    const r = await tablesUntil(page, (s) => (kind === 'offSchedule' ? s.tab === 'visits' && s.to - s.from < (before.to - before.from) / 4 : s.tab === 'levels' && code !== '' && (s.pick ?? s.levelSel?.cells.code) === code), 8000);
    ok(r.ok, kind === 'offSchedule' ? 'BL260: the off-schedule chip opens the Visits tab and zooms the Sweep to the edge' : `BL260: the non-monotonic chip opens the Levels tab with its code (${code}) picked`, `tab ${r.s.tab}, view ${Math.round((r.s.to - r.s.from) / 1000)} s of ${Math.round((before.to - before.from) / 1000)} s, pick ${r.s.pick}, level ${r.s.levelSel?.cells.code ?? '–'}`);
    await page.keyboard.press('Escape');
    await showSweep(page);
    await page.click('[data-testid=inl-fit]').catch(() => {});
    await page.waitForTimeout(300);
  }
  ok(o.rec.errors.length === 0, 'BL260: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

// ── BL428: touch on a phone ──────────────────────────────────────────────────────────────────────────────────────
const valOf = (p, px) => p.x0 + ((px - p.x) / p.w) * (p.x1 - p.x0);

export async function k16Touch(browser, base, flags, h) {
  const { ok, openPage, waitSummary } = h;
  console.log('\n=== K16: touch on a phone (BL428: pinch, double tap, the Pan and Zoom box tools)');
  const o = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  const tab = page.locator('[data-testid=inl-chart-tab-inl]');
  if (await tab.isVisible().catch(() => false)) await tab.click();
  const CHART = '[data-testid=inl-chart]';
  await page.locator(CHART).scrollIntoViewIfNeeded();
  const A = await ready(page, CHART);
  if (!A) {
    ok(false, 'BL428: a chart is drawn on the phone');
    await o.context.close();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
  const id = mainOf(A).id;
  const at = (S, fx, fy) => {
    const q = panel(S, id);
    return { x: S.rect.x + q.x + q.w * fx, y: S.rect.y + q.y + q.h * fy, q };
  };
  // A pinch: the fingers 60 px apart about the middle go to 120 px; the X span halves and the value under the midpoint stays.
  const S0 = await panelsOf(page, CHART);
  const m = at(S0, 0.45, 0.5);
  const v0 = valOf(m.q, m.x - S0.rect.x);
  await touch('touchStart', [{ x: m.x - 30, y: m.y }, { x: m.x + 30, y: m.y }]);
  for (let k = 1; k <= 6; k++) await touch('touchMove', [{ x: m.x - 30 - k * 5, y: m.y }, { x: m.x + 30 + k * 5, y: m.y }]);
  await touch('touchEnd', []);
  const S1 = await until(page, CHART, S0.sig);
  const q1 = panel(S1, id);
  const ratio = q1 ? (q1.x1 - q1.x0) / (m.q.x1 - m.q.x0) : NaN;
  const kept = q1 ? pxOf(q1, v0, 'x') - (m.x - S1.rect.x) : NaN;
  ok(q1 && Math.abs(ratio - 0.5) < 0.06 && Math.abs(kept) <= 2, 'BL428: a two-finger pinch zooms X about the fingers\' midpoint (the value under it kept)', `span × ${ratio.toFixed(3)}, the midpoint's value moved ${kept.toFixed(1)} px; ${dom(q1)}`);
  // A double tap fits.
  await page.waitForTimeout(GAP);
  const d = at(S1, 0.5, 0.5);
  for (let k = 0; k < 2; k++) {
    await touch('touchStart', [{ x: d.x, y: d.y }]);
    await touch('touchEnd', []);
    await page.waitForTimeout(60);
  }
  const S2 = await until(page, CHART, S1.sig);
  const q2 = panel(S2, id);
  const a0 = panel(A, id);
  const tolX = 1e-6 * Math.abs(a0.x1 - a0.x0);
  ok(q2 && Math.abs(q2.x0 - a0.x0) <= tolX && Math.abs(q2.x1 - a0.x1) <= tolX, 'BL428: a double tap fits the chart again', `${dom(q2)} (fitted ${dom(a0)})`);
  // One finger with the Pan tool (H) pans by the finger's path.
  await page.keyboard.press('h');
  await page.waitForTimeout(GAP);
  const S3 = (await panelsOf(page, CHART)) ?? S2;
  const p3 = at(S3, 0.3, 0.5);
  await touch('touchStart', [{ x: p3.x, y: p3.y }]);
  for (let k = 1; k <= 6; k++) await touch('touchMove', [{ x: p3.x + k * 10, y: p3.y }]);
  await touch('touchEnd', []);
  const S4 = await until(page, CHART, S3.sig);
  const q4 = panel(S4, id);
  const moved = q4 ? pxOf(q4, p3.q.x0, 'x') - p3.q.x : NaN;
  ok(q4 && Math.abs(moved - 60) <= 2, `BL428: one finger with the Pan tool pans (the data follow by ${moved.toFixed(1)} px of 60)`, dom(q4));
  // One finger with the Zoom box tool (Z) zooms X to the box.
  await page.keyboard.press('z');
  await page.waitForTimeout(GAP);
  const S5 = (await panelsOf(page, CHART)) ?? S4;
  const a5 = at(S5, 0.25, 0.3);
  const b5 = at(S5, 0.65, 0.7);
  const want = [valOf(a5.q, a5.x - S5.rect.x), valOf(a5.q, b5.x - S5.rect.x)];
  await touch('touchStart', [{ x: a5.x, y: a5.y }]);
  for (let k = 1; k <= 6; k++) await touch('touchMove', [{ x: a5.x + ((b5.x - a5.x) * k) / 6, y: a5.y + ((b5.y - a5.y) * k) / 6 }]);
  await touch('touchEnd', []);
  const S6 = await until(page, CHART, S5.sig);
  const q6 = panel(S6, id);
  const px = q6 ? Math.max(Math.abs(pxOf(a5.q, q6.x0, 'x') - (a5.x - S5.rect.x)), Math.abs(pxOf(a5.q, q6.x1, 'x') - (b5.x - S5.rect.x))) : NaN;
  ok(q6 && px <= 1.5, 'BL428: one finger with the Zoom box tool zooms X to the box (within 1.5 px)', `asked ${want.map((v) => v.toPrecision(5)).join('…')}, got ${dom(q6)}`);
  await page.keyboard.press('v');
  await fitted(page, CHART);
  ok(o.rec.errors.length === 0, 'BL428: no page error', o.rec.errors.slice(0, 3).join(' '));
  await cdp.detach().catch(() => {});
  await o.context.close();
}

// ── BL411: Norwegian ──────────────────────────────────────────────────────────────────────────────────────────────
export async function k16A11y(browser, base, flags, h) {
  const { ok, waitSummary } = h;
  console.log('\n=== K16: the key map and axe in Norwegian (BL411)');
  const o = await openThemed(h, browser, base, 'light');
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  const rows = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=inl-keys] [data-key-id]')].map((r) => [r.dataset.keyId, r.textContent.trim()])));
  const openMap = async () => {
    await page.click('[data-testid=inl-keys-open]');
    await page.waitForSelector('[data-testid=inl-keys] [data-key-id]', { timeout: 10000 });
  };
  await openMap();
  const en = await rows();
  await page.keyboard.press('Escape');
  await page.click('[data-testid=inl-lang]');
  await page.waitForFunction(() => document.documentElement.lang === 'nb' || document.documentElement.lang === 'no' || !!document.querySelector('[data-testid=inl-lang][aria-pressed=true]'), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(800);
  await openMap();
  const nb = await rows();
  const raw = await page.evaluate(() => (document.querySelector('[data-testid=inl-keys]')?.textContent.match(/inl\.keys\.[\w.-]+/g) ?? []).length);
  const same = Object.keys(en).filter((k) => nb[k] === en[k] && /[a-z]{4}/i.test(en[k].replace(/Ctrl|Shift|Alt|Space|Enter|Delete|Backspace|Home|End|PgUp|PgDn|Tab/g, '')));
  ok(Object.keys(nb).length === Object.keys(en).length && raw === 0 && same.length === 0, 'BL411: the key map in Norwegian has every row in Norwegian (none left in English, no raw key)', `${Object.keys(nb).length} rows; ${raw} raw; the same as in English: ${same.join(', ') || 'none'}`);
  if (!existsSync(AXE_PATH)) {
    ok(false, 'BL411: axe-core found', AXE_PATH);
  } else {
    const AXE = readFileSync(AXE_PATH, 'utf8');
    const map = await axeScan(page, AXE, '[data-testid=inl-keys]');
    await page.keyboard.press('Escape');
    const all = await axeScan(page, AXE);
    const hard = [...map, ...all].filter((v) => v.impact === 'serious' || v.impact === 'critical');
    ok(hard.length === 0, 'BL411: axe in Norwegian: no serious or critical violation on the page and the key map', hard.map((v) => `${v.id} (${v.n}): ${v.where.join(' | ')}`).join('; ') || `${map.length + all.length} lesser`);
  }
  await o.context.close();
}

// ── BL441: the per-module split of a chunk ───────────────────────────────────────────────────────────────────────
export function k16Bjs(ok) {
  console.log('\n=== K16: B-JS per module from source maps (BL441)');
  // Line 0 from x.ts, line 1 from y.ts for 4 characters, then x.ts again: x 5 + 2, y 4.
  const code = 'aaaa\nbbbbcc';
  const plain = bytesPerSource(code, { version: 3, sources: ['x.ts', 'y.ts'], mappings: 'AAAA;ACAA,IDAA' });
  const index = bytesPerSource(code, { version: 3, sections: [{ offset: { line: 0, column: 0 }, map: { version: 3, sources: ['x.ts'], mappings: 'AAAA' } }, { offset: { line: 1, column: 0 }, map: { version: 3, sources: ['y.ts', 'x.ts'], mappings: 'AAAA,ICAA' } }] });
  const want = JSON.stringify([['x.ts', 7], ['y.ts', 4]]);
  const got = (m) => JSON.stringify([...m].filter(([k]) => !k.startsWith('(')).sort());
  ok(got(plain) === want && got(index) === want && [...plain.values()].reduce((a, b) => a + b, 0) === code.length, 'BL441: check-bjs.mjs --modules shares a chunk\'s bytes by its source map (plain and index maps; the bytes add up)', `${got(plain)} ${got(index)}`);
}
