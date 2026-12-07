// O1b (docs/plotter/milestones-2.md O1 items 5–6): Send to FFT says what it sends and opens a tab, not the same window.
// Area "sendfft" (and "sendfftnb", the same in Norwegian): a one-channel CSV made here (20 000 rows every 1 µs) is
// sent at once from the File menu, whose item and tooltip name the trace, the range, the samples and the rate; a new
// page opens on the FFT tool, which says what it received and from which trace, and the plotter page stays where it
// was. Then a two-channel CSV is opened and X zoomed in: the item opens the popover, which picks trace b and the X
// range in view (its summary counts the samples in view, computed here from the same times); Send goes to the FFT
// page already open (no third page), which shows b and the new count; the toast names trace, range, samples and rate.
// With the FFT page closed, a send (the popover's whole-trace choice, kept for the session) opens a new page again.
// O1d-1 (item 7, area "sendfft" only): gen-10M-4ch (10 M samples a channel) is sent whole to a new FFT page and then
// to the one already open; each says "all 10 000 000 samples", its main peak (frequency and level) equals that of the
// same WAV opened in the FFT tool (within one bin and 0.1 dB), and no task on either page during the send is longer
// than 50 ms (PerformanceObserver "longtask").
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, expect, note, section, skip } from './lib.mjs';
import { choose, closeArea, openArea, openFiles, readState, session, waitFor, whenIdle } from './ui-lib.mjs';

const N = 20_000;
const DT = 1e-6;

function capture(name, cols) {
  const t = new Float64Array(N);
  const rows = [['time', ...cols].join(',')];
  for (let i = 0; i < N; i++) {
    const ts = (i * DT).toPrecision(12);
    t[i] = Number(ts);
    rows.push([ts, ...cols.map((_, k) => (Math.sin((2 * Math.PI * i) / (50 + 30 * k)) * (k + 1)).toPrecision(10))].join(','));
  }
  return { file: { name, mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') }, t };
}

const digits = (s) => Number(String(s).replace(/[\s  ]/g, ''));
const domains = (page) => page.evaluate(() => window.__plotter?.domains() ?? null);
const blur = (page) => page.evaluate(() => document.activeElement?.blur?.());
const received = (fft) => fft.evaluate(() => document.querySelector('[data-testid=fft-received]')?.textContent ?? '');

async function openFileMenu(page) {
  await blur(page);
  await page.click('[data-testid=plotter-tb-file-more]');
  const item = page.locator('[data-testid=plotter-send-fft]');
  await item.waitFor({ state: 'visible', timeout: 5000 });
  // The tooltip names samples once the core's plan is in (asked 120 ms after the view rests).
  await waitFor(page, async () => /\d/.test((await item.getAttribute('title')) ?? ''), 4000, 100);
  return { item, label: (await item.textContent()).trim(), title: (await item.getAttribute('title')) ?? '' };
}

/** Clicks `run` and returns the page it opened within `ms`, or null. */
async function newPageFrom(context, run, ms = 15000) {
  const ev = context.waitForEvent('page', { timeout: ms }).catch(() => null);
  await run();
  const p = await ev;
  if (p) {
    p.on('pageerror', (e) => session.pageErrors.push({ area: 'sendfft-fft', text: String(e.message).slice(0, 300) }));
    await p.waitForLoadState('load').catch(() => {});
  }
  return p;
}

async function flow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'sendfftnb' : 'sendfft';
  const W = nb
    ? { item: /^Send a til FFT-analysator$/, choose: /^Send til FFT-analysator…$/, tipWord: 'punkter', from: 'Fra plotteren', newTab: /Sendte .* i en ny fane/, oldTab: /som alt er åpen/, title: 'Send til FFT-analysator', view: 'X-området som vises' }
    : { item: /^Send a to FFT Analyzer$/, choose: /^Send to FFT Analyzer…$/, tipWord: 'samples', from: 'From the Plotter', newTab: /Sent .* in a new tab/, oldTab: /already open/, title: 'Send to FFT Analyzer', view: 'X range in view' };
  const { context, page } = await openArea(browser, base, area, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const one = capture('sendfft-one.csv', ['a']);
    const r = await openFiles(page, [one.file], 30000);
    if (!r.done?.ok) throw new Error(`the CSV did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);

    // 1. One trace, X not zoomed: the item names the trace and sends at once; its tooltip says what.
    const m1 = await openFileMenu(page);
    expect(
      `${area}: the File menu item and its tooltip name the trace, the range, the samples and the rate`,
      [
        W.item.test(m1.label) ? '' : `label "${m1.label}"`,
        /\ba\b/.test(m1.title) && m1.title.includes(`20 000 ${W.tipWord}`) && m1.title.includes('1 MS/s') ? '' : `tooltip "${m1.title}"`,
      ],
      `${m1.label} | ${m1.title}`
    );
    let toast = '';
    const watchToast = () => waitFor(page, async () => { toast = await page.evaluate(() => [...document.querySelectorAll('[role=status]')].map((e) => e.innerText).join(' | ')); return /MS\/s/.test(toast); }, 6000, 50);
    const fft = await newPageFrom(context, () => m1.item.click());
    await watchToast();
    const got1 = fft ? await waitFor(fft, async () => { const s = await received(fft); return s.includes(W.from) ? s : null; }, 15000, 100) : null;
    expect(
      `${area}: a send opens the FFT tool in a new page, which shows the trace and its samples; the plotter stays`,
      [
        fft ? '' : 'no new page opened',
        fft && new URL(fft.url()).pathname.startsWith('/fft/') ? '' : `new page at ${fft?.url()}`,
        got1 && /\ba\b/.test(got1) && got1.includes('20 000') && got1.includes('1 MS/s') && new RegExp(nb ? 'alle 20.000 punkter' : 'all 20.000 samples').test(got1) ? '' : `FFT note "${got1}"`,
        new URL(page.url()).pathname.startsWith('/plotter/') ? '' : `plotter page now at ${page.url()}`,
        W.newTab.test(toast) && toast.includes('20 000') && toast.includes('1 MS/s') ? '' : `toast "${toast}"`,
      ],
      `${got1} | ${toast}`
    );

    // 2. A second file (two traces) and X zoomed in: the popover picks trace b over the X range in view.
    const two = capture('sendfft-two.csv', ['a', 'b']);
    const r2 = await openFiles(page, [two.file], 30000);
    if (!r2.done?.ok) throw new Error(`the second CSV did not open: ${JSON.stringify(r2.done)}`);
    await blur(page);
    for (let k = 0; k < 3; k++) {
      await page.keyboard.press('+');
      await page.waitForTimeout(250);
      await whenIdle(page);
    }
    await page.waitForTimeout(600);
    const view = (await domains(page))?.x;
    const st = await readState(page);
    const bId = st?.traces?.filter((t) => t.label === 'b').at(-1)?.id;
    const want = view ? two.t.filter((x) => x >= view[0] && x <= view[1]).length : -1;
    const m2 = await openFileMenu(page);
    await m2.item.click();
    const pop = page.locator('[data-testid=plotter-send-pop]');
    const popShown = await pop.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
    if (bId) await choose(page.locator('[data-testid=plotter-send-trace]'), bId);
    await page.locator('[data-testid=plotter-send-range-view]').check();
    const summary = await waitFor(page, async () => page.evaluate(() => { const e = document.querySelector('[data-testid=plotter-send-summary]'); return e?.dataset.ready === '1' && /\d/.test(e.textContent) ? e.textContent : null; }), 5000, 100);
    const popText = popShown ? await pop.innerText() : '';
    const n2 = summary ? digits(/^([\d\s ]+)/.exec(summary)?.[1] ?? '') : NaN;
    expect(
      `${area}: with two traces and a zoomed view the item opens a popover; it picks trace and range and counts the samples in view`,
      [
        W.choose.test(m2.label) ? '' : `label "${m2.label}"`,
        popShown ? '' : 'no popover',
        popText.includes(W.title) && popText.includes(W.view) ? '' : `popover "${popText.slice(0, 160)}"`,
        bId ? '' : 'no trace b in the state',
        Math.abs(n2 - want) <= 1 ? '' : `summary "${summary}", want ${want} samples`,
        summary && summary.includes('1 MS/s') ? '' : `summary rate "${summary}"`,
      ],
      `${m2.label}; ${summary}; want ${want}`
    );
    const pagesBefore = context.pages().length;
    toast = '';
    await page.click('[data-testid=plotter-send-go]');
    await watchToast();
    const got2 = fft ? await waitFor(fft, async () => { const s = await received(fft); return /\bb\b/.test(s) ? s : null; }, 8000, 100) : null;
    await page.waitForTimeout(300);
    expect(
      `${area}: the second send goes to the FFT page already open (no new page), which shows trace b and its count`,
      [
        context.pages().length === pagesBefore ? '' : `${context.pages().length - pagesBefore} new page(s) opened`,
        got2 && Math.abs(digits(/, (?:all |alle )?([\d\s ]+) (samples|punkter)/.exec(got2)?.[1] ?? '') - want) <= 1 && got2.includes(W.view) ? '' : `FFT note "${got2}"`,
        W.oldTab.test(toast) && /\bb\b/.test(toast) && toast.includes(W.view) && toast.includes('1 MS/s') ? '' : `toast "${toast}"`,
        new URL(page.url()).pathname.startsWith('/plotter/') ? '' : `plotter page now at ${page.url()}`,
      ],
      `${got2} | ${toast}`
    );

    // 3. The FFT page closed: the next send (whole trace, the session's choice from the popover) opens a new page.
    await fft?.close();
    const m3 = await openFileMenu(page);
    await m3.item.click();
    await pop.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const kept = await page.locator('[data-testid=plotter-send-range-view]').isChecked().catch(() => false);
    await page.locator('[data-testid=plotter-send-range-all]').check();
    const fft2 = await newPageFrom(context, () => page.click('[data-testid=plotter-send-go]'));
    const got3 = fft2 ? await waitFor(fft2, async () => { const s = await received(fft2); return s.includes(W.from) ? s : null; }, 15000, 100) : null;
    const range = await page.evaluate(() => sessionStorage.getItem('ys.plotter.sendFft.v1'));
    expect(
      `${area}: with the FFT page closed a send opens a new one; the popover kept the range for the session`,
      [
        kept ? '' : 'the popover did not keep "X range in view"',
        fft2 ? '' : 'no new page opened',
        got3 && got3.includes('20 000') ? '' : `FFT note "${got3}"`,
        range === 'all' ? '' : `session range ${range}`,
      ],
      `${got3}`
    );
    await fft2?.close();
  } finally {
    for (const p of context.pages()) if (p !== page) await p.close().catch(() => {});
    await closeArea(area, context, page);
  }
}

/** Long tasks (> 50 ms) of every page of the context, kept from the page's start in `window.__longTasks`. */
const LONG_TASKS = () => {
  window.__longTasks = [];
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longTasks.push({ t: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true });
  } catch { /* no longtask timing */ }
};
const longTasks = (p, since = 0) => p.evaluate((s) => (window.__longTasks ?? []).filter((e) => e.t + e.d >= s).map((e) => Math.round(e.d)), since);
const shell = (p) => p.evaluate(() => { const e = document.querySelector('[data-testid=fft-shell]'); return e ? { ...e.dataset } : null; });

async function bigFlow(browser, base) {
  const file = join(OUT, 'gen-10M-4ch.wav');
  if (!existsSync(file)) { skip('sendfft: 10 M samples sent whole', 'fixture missing: run npm run fixtures'); return; }
  const N = 10_000_000;
  const { context, page } = await openArea(browser, base, 'sendfft10m', { start: 'keep', prepare: async (p) => { await p.context().addInitScript(LONG_TASKS); } });
  const pages = [];
  try {
    const r = await openFiles(page, [file], 120000);
    if (!r.done?.ok) throw new Error(`gen-10M-4ch did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
    await page.waitForTimeout(1500);
    const st = await readState(page);
    const first = st?.traces?.find((t) => t.visible !== false)?.id;
    const sendOnce = async (expectNew) => {
      const m = await openFileMenu(page);
      await m.item.click();
      const pop = page.locator('[data-testid=plotter-send-pop]');
      if (await pop.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
        if (first) await choose(page.locator('[data-testid=plotter-send-trace]'), first);
        await page.locator('[data-testid=plotter-send-range-all]').check().catch(() => {});
      }
      const t0 = await page.evaluate(() => performance.now());
      const w0 = Date.now();
      const go = () => (pop.isVisible().then((v) => (v ? page.click('[data-testid=plotter-send-go]') : null)));
      const fft = expectNew ? await newPageFrom(context, go, 60000) : (await go(), pages[0]);
      const opened = Date.now() - w0;
      if (fft && !pages.includes(fft)) pages.push(fft);
      const note1 = fft ? await waitFor(fft, async () => { const s = await received(fft); return /10.000.000/.test(s) ? s : null; }, 90000, 200) : null;
      const arrived = Date.now() - w0;
      // The analysis of the received record (Welch over every sample) in the FFT tool's worker.
      const res = fft ? await waitFor(fft, async () => { const d = await shell(fft); return d && Number(d.full) === N && /from Plotter/.test(d.result) ? d : null; }, 120000, 200) : null;
      const analysed = Date.now() - w0;
      await page.waitForTimeout(500);
      const ltPlot = await longTasks(page, t0);
      const ltFft = fft ? await longTasks(fft, await fft.evaluate(() => performance.getEntriesByName('fft-handoff-receive').at(-1)?.startTime ?? 0)) : [];
      return { fft, note: note1, res, ltPlot, ltFft, opened, arrived, analysed };
    };
    const a = await sendOnce(true);
    const b = a.fft ? await sendOnce(false) : null;
    // The same WAV opened in the FFT tool directly.
    const direct = await context.newPage();
    pages.push(direct);
    await direct.goto(`${base}/fft/main`);
    await direct.locator('input[type=file]').first().setInputFiles(file);
    const ref = await waitFor(direct, async () => { const d = await shell(direct); return d && Number(d.full) === N ? d : null; }, 180000, 300);
    const cmp = (x) => {
      if (!x?.res || !ref) return [`no result (${x?.res ? '' : 'sent'}${ref ? '' : ' direct'})`];
      const df = Number(ref.df);
      return [
        Math.abs(Number(x.res.toneHz) - Number(ref.toneHz)) <= df ? '' : `peak ${x.res.toneHz} Hz vs ${ref.toneHz} Hz (bin ${df} Hz)`,
        Math.abs(Number(x.res.toneDbv) - Number(ref.toneDbv)) <= 0.1 ? '' : `level ${x.res.toneDbv} dBV vs ${ref.toneDbv} dBV`,
      ];
    };
    const lt = (x) => [x.ltPlot.some((d) => d > 50) ? `plotter long tasks ${x.ltPlot.join(', ')} ms` : '', x.ltFft.some((d) => d > 50) ? `FFT long tasks ${x.ltFft.join(', ')} ms` : ''];
    const words = (x) => (x.note && /all 10.000.000 samples at 100 MS\/s/.test(x.note) ? '' : `FFT note "${x.note}"`);
    expect('sendfft: 10 M samples sent whole to a new FFT page: "all 10 000 000 samples", the peak equals the WAV opened there, no long tasks', [a.fft ? '' : 'no new page', words(a), ...cmp(a), ...lt(a)], `${a.note}; peak ${a.res?.toneHz} Hz ${a.res?.toneDbv} dBV (direct ${ref?.toneHz} Hz ${ref?.toneDbv} dBV, bin ${ref?.df} Hz)`);
    if (b) expect('sendfft: 10 M samples sent whole to the FFT page already open, the same peak, no long tasks', [context.pages().length === 2 + 1 ? '' : `${context.pages().length} pages`, words(b), ...cmp(b), ...lt(b)], `${b.note}`);
    note('sendfft: 10 M samples, times from the click (new page / page open)', `tab opened ${a.opened} ms; note shown ${a.arrived} / ${b?.arrived} ms; analysed ${a.analysed} / ${b?.analysed} ms (worker ${a.res?.ms} / ${b?.res?.ms} ms); longest task plotter ${Math.max(0, ...a.ltPlot, ...(b?.ltPlot ?? []))} ms, FFT ${Math.max(0, ...a.ltFft, ...(b?.ltFft ?? []))} ms`);
  } finally {
    for (const p of context.pages()) if (p !== page) await p.close().catch(() => {});
    await closeArea('sendfft10m', context, page);
  }
}

export async function runSendfft(browser, base) {
  section('sendfft');
  await flow(browser, base, 'en');
  await bigFlow(browser, base);
}

export async function runSendfftNb(browser, base) {
  section('sendfft nb');
  await flow(browser, base, 'nb');
}
