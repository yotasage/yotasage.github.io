// O1a (docs/plotter/milestones-2.md O1 items 1–2): Fit Y and a trace's sampling rate. Area "fity" (and "fitynb", the
// same in Norwegian with fewer fits): a CSV made here (three channels, 20 000 rows every 800 ps) gets channel b on the
// right axis and channel c in lane 2, stacked; with X zoomed in, each of the four Fit Y commands (Y, Shift+Y, Alt+Y,
// Shift+Alt+Y) sets the Y limits of the lanes and axes it touches to the data's min and max over the X range in view or
// the whole record with the automatic Y's 7 % margin (computed here from the same numbers), leaves X and the other
// axes alone, and one Zoom back (B) gives the previous limits again (D3: a fit is a view change, as Fit is). The View
// group's Fit Y menu has the four items with their keys and runs them; in the X–Y plot type they are disabled and say
// why; the site palette lists them. The Stats tab says "Sample rate 1.25 GS/s (step 800 ps)" for that trace, and for
// a second CSV with jittered times the average rate with the smallest and largest step and the uneven-spacing note.
import { expect, section } from './lib.mjs';
import { choose, closeArea, openArea, openFiles, readState, waitFor, whenIdle } from './ui-lib.mjs';

const N = 20_000;
const DT = 8e-10;

/** The uniform capture: the CSV text and the numbers as the page reads them (parsed from the same text). */
function uniformCapture() {
  const t = new Float64Array(N);
  const ch = { a: new Float64Array(N), b: new Float64Array(N), c: new Float64Array(N) };
  const rows = ['time,a,b,c'];
  for (let i = 0; i < N; i++) {
    const ts = (i * DT).toPrecision(15);
    const a = (Math.sin((2 * Math.PI * i) / 2000) * 2 + (i === 15_000 ? 6 : 0) + (i % 7) * 0.01).toPrecision(12);
    const b = (100 + 30 * Math.cos((2 * Math.PI * i) / 5000) + (i === 4_000 ? -50 : 0)).toPrecision(12);
    const c = (0.5 * Math.sin((2 * Math.PI * i) / 900) - 3 + (i % 11) * 0.002).toPrecision(12);
    rows.push(`${ts},${a},${b},${c}`);
    t[i] = Number(ts);
    ch.a[i] = Number(a);
    ch.b[i] = Number(b);
    ch.c[i] = Number(c);
  }
  return { name: 'fity-uniform.csv', text: rows.join('\n') + '\n', t, ch };
}

/** Times 1 ms apart, every other one 0.3 ms late: steps 0.7 ms and 1.3 ms, 1 ms on average. */
function jitterCapture() {
  const rows = ['time,jit'];
  for (let i = 0; i < 2001; i++) rows.push(`${(i * 1e-3 + (i % 2) * 3e-4).toPrecision(12)},${Math.sin(i / 30).toPrecision(10)}`);
  return { name: 'fity-jitter.csv', text: rows.join('\n') + '\n' };
}

function minMax(t, v, range) {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < v.length; i++) {
    if (range && (t[i] < range[0] || t[i] > range[1])) continue;
    if (v[i] < min) min = v[i];
    if (v[i] > max) max = v[i];
  }
  return { min, max };
}

/** The automatic Y's margin (lib/plotter/fitY.ts fitLimits on a linear axis). */
function padded(b) {
  const p = (b.max - b.min) * 0.07;
  return [b.min - p, b.max + p];
}

const union = (...bs) => ({ min: Math.min(...bs.map((b) => b.min)), max: Math.max(...bs.map((b) => b.max)) });
const domains = (page) => page.evaluate(() => window.__plotter?.domains() ?? null);
const near = (a, b) => !!a && !!b && Math.abs(a[0] - b[0]) <= 1e-9 * Math.abs(b[1] - b[0]) && Math.abs(a[1] - b[1]) <= 1e-9 * Math.abs(b[1] - b[0]);
const fmt = (l) => (l ? `[${l[0].toPrecision(7)}, ${l[1].toPrecision(7)}]` : 'none');

/** Waits until the shown limits match `want` ({ y: {lane: lim}, yRight: {lane: lim} }); returns the problems. */
async function shownAs(page, want, tag, before) {
  let d = null;
  await waitFor(page, async () => {
    await whenIdle(page);
    d = await domains(page);
    return d && Object.entries(want.y ?? {}).every(([k, l]) => near(d.y[k], l)) && Object.entries(want.yRight ?? {}).every(([k, l]) => near(d.yRight[k], l));
  }, 5000, 100);
  const p = [];
  if (!d) return [`${tag}: no frame`];
  for (const [k, l] of Object.entries(want.y ?? {})) if (!near(d.y[k], l)) p.push(`${tag}: lane ${k} left ${fmt(d.y[k])}, not ${fmt(l)}`);
  for (const [k, l] of Object.entries(want.yRight ?? {})) if (!near(d.yRight[k], l)) p.push(`${tag}: lane ${k} right ${fmt(d.yRight[k])}, not ${fmt(l)}`);
  if (before) {
    if (d.x[0] !== before.x[0] || d.x[1] !== before.x[1]) p.push(`${tag}: X moved`);
    for (let k = 0; k < d.y.length; k++) if (!(k in (want.y ?? {})) && !near(d.y[k], before.y[k])) p.push(`${tag}: lane ${k} left moved`);
    for (let k = 0; k < d.yRight.length; k++) if (!(k in (want.yRight ?? {})) && d.yRight[k] && !near(d.yRight[k], before.yRight[k])) p.push(`${tag}: lane ${k} right moved`);
  }
  return p;
}

const blur = (page) => page.evaluate(() => document.activeElement?.blur?.());

async function inspect(page, i) {
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  await page.locator('[data-testid=plotter-trace-inspect]').nth(i).click();
  await page.waitForSelector('[data-testid=plotter-inspector-lane]', { timeout: 8000 });
}

/** Runs one fit by key (or by `run`), checks the limits, then one Zoom back and the limits before. */
async function fitAndBack(page, tag, key, want, run = null) {
  const before = await domains(page);
  await blur(page);
  if (run) await run();
  else await page.keyboard.press(key);
  const p = await shownAs(page, want, tag, before);
  await blur(page);
  await page.keyboard.press('b');
  p.push(...(await shownAs(page, { y: Object.fromEntries(before.y.map((l, k) => [k, l]).filter(([, l]) => l)), yRight: Object.fromEntries(before.yRight.map((l, k) => [k, l]).filter(([, l]) => l)) }, `${tag}, zoom back`)));
  return p;
}

async function openStats(page) {
  if (await page.locator('[data-testid=plotter-tab-stats]').isVisible().catch(() => false)) await page.click('[data-testid=plotter-tab-stats]');
  else await page.click('[data-testid=plotter-status-tab-stats]');
  await page.waitForSelector('[data-testid=plotter-stats-rate]', { timeout: 8000 });
}

// O3 (owner, 2026-12-07): the rate and step are the Stats grid's first tiles: "label value | label value [note]".
const rateText = (page) =>
  page.evaluate(() => {
    const tile = (id) => { const e = document.querySelector(`[data-testid=${id}]`); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; };
    const note = document.querySelector('[data-testid=plotter-stats-uneven]')?.textContent ?? '';
    const first = document.querySelector('[data-testid=plotter-stats-tiles] [data-testid]')?.getAttribute('data-testid') ?? '';
    return `${tile('plotter-stats-rate')} | ${tile('plotter-stats-step')}${note ? ` ${note}` : ''}${first === 'plotter-stats-rate' ? '' : ` (first tile ${first})`}`;
  }).catch(() => '');

async function flow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'fitynb' : 'fity';
  const cap = uniformCapture();
  const { context, page } = await openArea(browser, base, area, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const r = await openFiles(page, [{ name: cap.name, mimeType: 'text/csv', buffer: Buffer.from(cap.text) }], 30000);
    if (!r.done?.ok) throw new Error(`the capture did not open: ${JSON.stringify(r.done)}`);
    // The autosave (800 ms debounce) holds the opened traces.
    const st = (await waitFor(page, async () => { const x = await readState(page); return ['a', 'b', 'c'].every((n) => x?.traces?.some((t) => t.label === n)) ? x : null; }, 8000, 200)) || (await readState(page));
    const idx = Object.fromEntries(['a', 'b', 'c'].map((n) => [n, st.traces.findIndex((t) => t.label === n)]));
    if (Object.values(idx).some((i) => i < 0)) throw new Error(`traces ${st.traces.map((t) => t.label).join(', ')}`);
    // b on the right axis, c in lane 2, stacked: lane 0 holds a (left) and b (right), lane 1 holds c.
    await inspect(page, idx.b);
    await choose(page.locator('[data-testid=plotter-inspector-yaxis]'), 'right');
    await inspect(page, idx.c);
    await choose(page.locator('[data-testid=plotter-inspector-lane]'), '1');
    await page.click('[data-testid=plotter-toggle-stacked]');
    await waitFor(page, async () => (await domains(page))?.y.length === 2 && !!(await domains(page))?.yRight[0], 5000);
    // Zoom X in around the centre (three times + : the middle half or so), then select a.
    await blur(page);
    for (let k = 0; k < 3; k++) {
      await page.keyboard.press('+');
      await page.waitForTimeout(250);
      await whenIdle(page);
    }
    await page.waitForTimeout(600);
    await inspect(page, idx.a);
    await whenIdle(page);
    const view = (await domains(page)).x;
    const inView = (v) => minMax(cap.t, v, view);
    const whole = (v) => minMax(cap.t, v, null);
    const all = { y: { 0: padded(inView(cap.ch.a)), 1: padded(inView(cap.ch.c)) }, yRight: { 0: padded(inView(cap.ch.b)) } };
    const allFull = { y: { 0: padded(whole(cap.ch.a)), 1: padded(whole(cap.ch.c)) }, yRight: { 0: padded(whole(cap.ch.b)) } };
    const zoomed = view[1] - view[0] < 0.7 * (cap.t[N - 1] - cap.t[0]);
    // The dip of b (row 4000) is outside the view, so "in view" and "whole X" differ on the right axis.
    const differs = !near(padded(inView(cap.ch.b)), padded(whole(cap.ch.b)));

    const p = [zoomed ? '' : `X not zoomed in: ${view}`, differs ? '' : 'b has the same bounds in view as over the whole record'];
    if (!nb) {
      p.push(...(await fitAndBack(page, 'Y (selected a, in view)', 'y', { y: { 0: padded(inView(cap.ch.a)) } })));
      p.push(...(await fitAndBack(page, 'Shift+Y (all, in view)', 'Shift+KeyY', all)));
      p.push(...(await fitAndBack(page, 'Alt+Y (selected a, whole X)', 'Alt+KeyY', { y: { 0: padded(whole(cap.ch.a)) } })));
      p.push(...(await fitAndBack(page, 'Shift+Alt+Y (all, whole X)', 'Shift+Alt+KeyY', allFull)));
      await inspect(page, idx.b);
      p.push(...(await fitAndBack(page, 'Y (selected b, right axis)', 'y', { yRight: { 0: padded(inView(cap.ch.b)) } })));
      await inspect(page, idx.a);
    } else {
      p.push(...(await fitAndBack(page, 'Shift+Y (all, in view)', 'Shift+KeyY', all)));
    }
    expect(`${area}: each Fit Y sets the Y limits to the data's min and max over the range with the 7 % margin; one Zoom back restores them`, p, `X in view ${view.map((x) => x.toPrecision(5)).join('–')} s`);

    // The View group's Fit Y menu: four items with their keys; one runs.
    const menu = page.locator('[data-testid=plotter-fity-menu]');
    await menu.click();
    const items = ['plotter-fity-sel', 'plotter-fity-all', 'plotter-fity-sel-full', 'plotter-fity-all-full'];
    const got = await Promise.all(items.map((id) => page.locator(`[data-testid=${id}]`).evaluate((e) => ({ text: e.innerText.replace(/\s+/g, ' ').trim(), title: e.title, disabled: e.disabled })).catch(() => null)));
    const menuLabel = await menu.getAttribute('aria-label');
    const want = nb
      ? [['Valgt kurve', 'Y'], ['Alle kurver', 'Shift+Y'], ['Valgt kurve', 'Alt+Y'], ['Alle kurver', 'Shift+Alt+Y']]
      : [['Selected trace', 'Y'], ['All traces', 'Shift+Y'], ['Selected trace', 'Alt+Y'], ['All traces', 'Shift+Alt+Y']];
    const mp = [menuLabel === (nb ? 'Tilpass Y' : 'Fit Y') ? '' : `menu "${menuLabel}"`];
    got.forEach((g, i) => {
      if (!g) mp.push(`${items[i]} missing`);
      else if (g.text !== `${want[i][0]} ${want[i][1]}` || g.disabled) mp.push(`${items[i]}: "${g.text}"${g.disabled ? ' disabled' : ''}`);
    });
    mp.push(...(await fitAndBack(page, 'menu: all traces in view', null, all, () => page.click('[data-testid=plotter-fity-all]'))));
    expect(`${area}: the Fit Y menu lists the four commands with their keys and runs them`, mp, got.map((g) => g?.text).join(' · '));

    // X–Y: the items are disabled and say why.
    if (!nb) {
      await choose(page.locator('[data-testid=plotter-mode-select]'), 'xy');
      await menu.click();
      const off = await Promise.all(items.map((id) => page.locator(`[data-testid=${id}]`).evaluate((e) => ({ title: e.title, disabled: e.disabled }))));
      await page.keyboard.press('Escape');
      await choose(page.locator('[data-testid=plotter-mode-select]'), 'line');
      expect('fity: in the X–Y plot type the Fit Y items are disabled and say why', off.map((o, i) => (o.disabled && /not on this plot type/.test(o.title) ? '' : `${items[i]}: ${JSON.stringify(o)}`)), off[0]?.title);
    }

    // The site palette lists the four commands with their keys.
    await blur(page);
    await page.keyboard.press('Control+k');
    const group = page.locator('[data-section=page]');
    await group.waitFor({ timeout: 3000 }).catch(() => {});
    const opts = await waitFor(page, async () => { const t = await group.locator('[role=option]').allTextContents(); return t.length >= 25 ? t : null; }, 3000) || [];
    await page.keyboard.press('Escape');
    const names = nb
      ? ['Tilpass Y til valgt kurve', 'Tilpass Y til alle kurver', 'Tilpass Y til valgt kurve over hele X-aksen', 'Tilpass Y til alle kurver over hele X-aksen']
      : ['Fit Y to the selected trace', 'Fit Y to all traces', 'Fit Y to the selected trace over the whole X axis', 'Fit Y to all traces over the whole X axis'];
    const keys = ['Y', 'Shift+Y', 'Alt+Y', 'Shift+Alt+Y'];
    expect(`${area}: the site palette lists the four Fit Y commands with their keys`, names.map((n, i) => (opts.some((o) => o.startsWith(n) && o.endsWith(keys[i]) && !o.slice(n.length, -keys[i].length).includes('over')) ? '' : `no "${n}" with ${keys[i]}`)), `${opts.length} commands`);

    // The sampling rate on the Stats tab: uniform, then the jittered capture.
    await openStats(page);
    const uni = await waitFor(page, async () => { const t = await rateText(page); return /1\.25 GS\/s/.test(t) ? t : null; }, 5000) || (await rateText(page));
    const wantUni = nb ? 'Samplingsrate 1.25 GS/s | Samplingssteg 800 ps' : 'Sample rate 1.25 GS/s | Sample step 800 ps';
    const jit = jitterCapture();
    const r2 = await openFiles(page, [{ name: jit.name, mimeType: 'text/csv', buffer: Buffer.from(jit.text) }], 30000);
    const st2 = (await waitFor(page, async () => { const x = await readState(page); return x?.traces?.some((t) => t.label === 'jit') ? x : null; }, 8000, 200)) || (await readState(page));
    const ij = st2.traces.findIndex((t) => t.label === 'jit');
    if (ij >= 0) await inspect(page, ij);
    await openStats(page);
    const avg = await waitFor(page, async () => { const t = await rateText(page); return /kS\/s/.test(t) ? t : null; }, 5000) || (await rateText(page));
    const wantAvg = nb ? 'Gjennomsnittlig rate 1 kS/s | Steg 700 µs – 1.3 ms Samplene ligger ikke med jevn avstand.' : 'Average rate 1 kS/s | Step 700 µs – 1.3 ms The samples are not evenly spaced.';
    expect(`${area}: the Stats tab's first tiles give the sample rate (1.25 GS/s) and step of a uniform trace, the average rate and min – max step of an uneven one`, [
      uni.trim() === wantUni ? '' : `uniform "${uni}"`,
      r2.done?.ok && ij >= 0 ? '' : 'the jittered capture did not open',
      avg.replace(/\s+/g, ' ').trim() === wantAvg ? '' : `uneven "${avg}"`,
    ], `${uni} | ${avg}`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runFity(browser, base) {
  section('fity');
  await flow(browser, base, 'en');
}

export async function runFityNb(browser, base) {
  section('fity nb');
  await flow(browser, base, 'nb');
}
