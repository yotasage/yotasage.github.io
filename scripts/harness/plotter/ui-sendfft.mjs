// O1b (docs/plotter/milestones-2.md O1 items 5–6): Send to FFT says what it sends and opens a tab, not the same window;
// O1d-2 (item 8): Quick and Advanced. Area "sendfft" (and "sendfftnb", the same in Norwegian):
// 1. A one-channel CSV made here (20 000 rows every 1 µs): the toolbar's Quick button (its tooltip names the trace, the
//    range, the samples and the rate; the File menu has Quick and Advanced) sends at once, no dialog: a new page opens
//    on the FFT tool, which says "all 20 000 samples"; the plotter page stays.
// 2. A two-channel CSV, X zoomed in: the plot's right-click menu has Quick and Advanced; Quick sends the X range in view
//    at once to the FFT page already open (no new page, no dialog), with the count computed here from the same times.
// 3. A 1 M-sample WAV made here (1 MS/s), cursors A and B on: the toolbar's Advanced opens the dialog, which picks the
//    WAV's trace, "between cursors A and B" and "reduce to 65 536"; the summary shows the factor, count and rate; Send
//    delivers that count and the FFT note says decimated from the A–B count. The choices are in sessionStorage.
// 4. Quick afterwards (the key Q) sends the same A–B range, every sample; Shift+Q opens the dialog and Esc closes it;
//    the site palette (Ctrl+K) lists both with their keys. With the FFT page closed, a send opens a new one.
// O1e (item 9): differential pairs, several traces and adding sends: ui-sendfft-pair.mjs (both areas); families of runs (BL758): ui-sendfft-runs.mjs (both areas).
// O1d-1 (item 7, area "sendfft" only): gen-10M-4ch (10 M samples a channel) is sent whole to a new FFT page and then
// to the one already open; each says "all 10 000 000 samples", its main peak (frequency and level) equals that of the
// same WAV opened in the FFT tool (within one bin and 0.1 dB), and no task on either page during the send is longer
// than 50 ms (PerformanceObserver "longtask").
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, expect, note, section, skip } from './lib.mjs';
import { pairFlow } from './ui-sendfft-pair.mjs';
import { runsFlow, whyFlow } from './ui-sendfft-runs.mjs';
import { canvasBox, choose, closeArea, openArea, openFiles, readState, session, waitFor, whenIdle } from './ui-lib.mjs';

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

/** A mono 16-bit WAV of `n` samples at `fs` (a 10 kHz tone). */
function wav(name, n, fs) {
  const b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(fs, 24); b.writeUInt32LE(2 * fs, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(12000 * Math.sin((2 * Math.PI * 1e4 * i) / fs)), 44 + 2 * i);
  return { name, mimeType: 'audio/wav', buffer: b };
}

/** Thin and no-break spaces (the plotter's digit groups) as plain spaces. */
const norm = (s) => String(s ?? '').replace(/[   ]/g, ' ');
/** An item's words without its key hint (the menu's kbd). */
const words = (el) => el.evaluate((e) => [...e.childNodes].filter((n) => !(n instanceof Element && n.tagName === 'KBD')).map((n) => n.textContent).join('').trim()).catch(() => '');
const digits = (s) => Number(String(s).replace(/[\s  ]/g, ''));
const domains = (page) => page.evaluate(() => window.__plotter?.domains() ?? null);
const blur = (page) => page.evaluate(() => document.activeElement?.blur?.());
const received = (fft) => fft.evaluate(() => document.querySelector('[data-testid=fft-received]')?.textContent ?? '');
const shown = (page, id) => page.locator(`[data-testid=${id}]`).isVisible().catch(() => false);
/** The count of the FFT note ("…, all 20 000 samples at …" or "…, 62 500 samples at …, decimated ×6 from 333 334"). */
const noteCount = (s) => digits(/\), (?:all |alle )?([\d\s  ]+) (?:samples|punkter)/.exec(s ?? '')?.[1] ?? '');

async function openFileMenu(page) {
  await blur(page);
  await page.click('[data-testid=plotter-tb-file-more]');
  const item = page.locator('[data-testid=plotter-send-fft]');
  await item.waitFor({ state: 'visible', timeout: 5000 });
  // The tooltip names samples once the core's plan is in (asked 120 ms after the view rests).
  await waitFor(page, async () => /\d/.test((await item.getAttribute('title')) ?? ''), 4000, 100);
  const adv = page.locator('[data-testid=plotter-send-fft-advanced]');
  return { item, adv, label: await words(item), advLabel: await words(adv), title: norm(await item.getAttribute('title')) };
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
    ? { quick: /^Hurtigsend a til FFT$/, adv: /^Avansert sending til FFT…$/, tipWord: 'punkter', from: 'Fra plotteren', newTab: /Sendte .* i en ny fane/, oldTab: /som alt er åpen/, title: 'Send til FFT-analysator', view: 'X-området som vises', ab: 'mellom markørene A og B', abRadio: 'Mellom markørene A og B', decimated: /desimert ×(\d+) med antialiasfilter fra ([\d\s  ]+)/, keyQuick: 'Hurtigsend til FFT', keyAdv: 'Avansert sending til FFT…', reduce: 'Reduser til' }
    : { quick: /^Quick send a to FFT$/, adv: /^Advanced send to FFT…$/, tipWord: 'samples', from: 'From the Plotter', newTab: /Sent .* in a new tab/, oldTab: /already open/, title: 'Send to FFT Analyzer', view: 'X range in view', ab: 'between cursors A and B', abRadio: 'Between cursors A and B', decimated: /decimated ×(\d+) with an anti-alias filter from ([\d\s  ]+)/, keyQuick: 'Quick send to FFT', keyAdv: 'Advanced send to FFT…', reduce: 'Reduce to' };
  const { context, page } = await openArea(browser, base, area, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const one = capture('sendfft-one.csv', ['a']);
    const r = await openFiles(page, [one.file], 30000);
    if (!r.done?.ok) throw new Error(`the CSV did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);

    // 1. One trace, X not zoomed: the File menu has Quick (naming the trace) and Advanced; the toolbar's Quick button
    // sends at once, no dialog; its tooltip says what.
    const m1 = await openFileMenu(page);
    await page.keyboard.press('Escape');
    const qb = page.locator('[data-testid=plotter-tb-send-quick]');
    await waitFor(page, async () => /\d/.test((await qb.getAttribute('title')) ?? ''), 4000, 100);
    const qTitle = norm(await qb.getAttribute('title'));
    expect(
      `${area}: the File menu has Quick and Advanced; the toolbar's Quick tooltip names the trace, the range, the samples, the rate and its key`,
      [
        W.quick.test(m1.label) ? '' : `Quick label "${m1.label}"`,
        W.adv.test(m1.advLabel) ? '' : `Advanced label "${m1.advLabel}"`,
        /\ba\b/.test(qTitle) && qTitle.includes(`20 000 ${W.tipWord}`) && qTitle.includes('1 MS/s') && qTitle.includes('(Q)') ? '' : `tooltip "${qTitle}"`,
        (await page.locator('[data-testid=plotter-tb-send-advanced]').getAttribute('title'))?.includes('(Shift+Q)') ? '' : 'Advanced button tooltip without Shift+Q',
      ],
      `${m1.label} | ${m1.advLabel} | ${qTitle}`
    );
    let toast = '';
    const watchToast = (re = /MS\/s/) => waitFor(page, async () => { toast = norm(await page.evaluate(() => [...document.querySelectorAll('[role=status]')].map((e) => e.innerText).join(' | '))); return re.test(toast); }, 6000, 50);
    const fft = await newPageFrom(context, () => qb.click());
    const dialog1 = await shown(page, 'plotter-send-modal');
    await watchToast();
    const got1 = fft ? await waitFor(fft, async () => { const s = await received(fft); return s.includes(W.from) ? s : null; }, 15000, 100) : null;
    expect(
      `${area}: Quick from the toolbar sends at once (no dialog): a new FFT page shows the trace and all its samples; the plotter stays`,
      [
        fft ? '' : 'no new page opened',
        dialog1 ? 'a dialog opened' : '',
        fft && new URL(fft.url()).pathname.startsWith('/fft/') ? '' : `new page at ${fft?.url()}`,
        got1 && /\ba\b/.test(got1) && got1.includes('1 MS/s') && new RegExp(nb ? 'alle 20.000 punkter' : 'all 20.000 samples').test(got1) ? '' : `FFT note "${got1}"`,
        new URL(page.url()).pathname.startsWith('/plotter/') ? '' : `plotter page now at ${page.url()}`,
        W.newTab.test(toast) && toast.includes('20 000') && toast.includes('1 MS/s') ? '' : `toast "${toast}"`,
      ],
      `${got1} | ${toast}`
    );

    // 2. A second file (two traces) and X zoomed in: the right-click menu's Quick sends the X range in view at once.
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
    const want = view ? two.t.filter((x) => x >= view[0] && x <= view[1]).length : -1;
    const box = await canvasBox(page);
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3, { button: 'right' });
    const ctxQuick = page.locator('[data-testid=plotter-ctx-send-quick]');
    const ctxShown = await ctxQuick.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
    const ctxLabels = ctxShown ? [(await ctxQuick.textContent()).trim(), (await page.locator('[data-testid=plotter-ctx-send-advanced]').textContent()).trim()] : [];
    const pagesBefore = context.pages().length;
    toast = '';
    if (ctxShown) await ctxQuick.click();
    await watchToast(W.oldTab);
    const dialog2 = await shown(page, 'plotter-send-modal');
    const got2 = fft ? await waitFor(fft, async () => { const s = await received(fft); return s.includes(W.view) ? s : null; }, 8000, 100) : null;
    await page.waitForTimeout(300);
    expect(
      `${area}: the right-click menu has Quick and Advanced; Quick sends the X range in view at once to the FFT page already open`,
      [
        ctxShown ? '' : 'no Quick item in the right-click menu',
        ctxLabels.length === 2 && /FFT/.test(ctxLabels[0]) && W.adv.test(ctxLabels[1]) ? '' : `items "${ctxLabels.join(' | ')}"`,
        dialog2 ? 'a dialog opened' : '',
        context.pages().length === pagesBefore ? '' : `${context.pages().length - pagesBefore} new page(s) opened`,
        got2 && Math.abs(noteCount(got2) - want) <= 1 ? '' : `FFT note "${got2}", want ${want} samples`,
        W.oldTab.test(toast) && toast.includes(W.view) && toast.includes('1 MS/s') ? '' : `toast "${toast}"`,
      ],
      `${ctxLabels.join(' | ')}; ${got2}; want ${want}`
    );

    // 3. A 1 M-sample WAV, cursors A and B on: Advanced picks its trace, A–B and "reduce to 65 536".
    const NW = 1_000_000;
    const r3 = await openFiles(page, [wav('sendfft-1M.wav', NW, 1_000_000)], 60000);
    if (!r3.done?.ok) throw new Error(`the WAV did not open: ${JSON.stringify(r3.done)}`);
    await whenIdle(page);
    await blur(page);
    await page.keyboard.press('r');
    await whenIdle(page);
    // The state is read from the autosave, which comes a while after the load (later on a busy PC): the WAV's trace first.
    let st = await waitFor(page, async () => { const x = await readState(page); return x?.traces?.at(-1)?.label === 'Audio' ? x : null; }, 15000, 200);
    if (!st) throw new Error('the WAV is not in the autosave after 15 s');
    if (!st?.cursors?.enabled) {
      await page.keyboard.press('c');
      await waitFor(page, async () => (await readState(page))?.cursors?.enabled, 3000, 100);
    }
    st = await readState(page);
    const wId = st?.traces?.at(-1)?.id;
    const [ca, cb] = [Math.min(st.cursors.a, st.cursors.b), Math.max(st.cursors.a, st.cursors.b)];
    // Samples i / fs of the WAV inside [A, B].
    const abWant = Math.max(0, Math.min(NW - 1, Math.floor(cb * 1e6 + 1e-6)) - Math.max(0, Math.ceil(ca * 1e6 - 1e-6)) + 1);
    await page.click('[data-testid=plotter-tb-send-advanced]');
    const modal = page.locator('[data-testid=plotter-send-modal]');
    const modalShown = await modal.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
    if (wId) await choose(page.locator('[data-testid=plotter-send-trace]'), wId);
    await page.locator('[data-testid=plotter-send-range-ab]').check().catch(() => {});
    await page.locator('[data-testid=plotter-send-reduce]').check().catch(() => {});
    await page.locator('[data-testid=plotter-send-reduce-n]').fill('65536').catch(() => {});
    const sum = await waitFor(page, async () => page.evaluate(() => {
      const e = document.querySelector('[data-testid=plotter-send-summary]');
      return e?.dataset.ready === '1' && Number(e.dataset.factor) > 1 ? { text: e.textContent, sent: Number(e.dataset.sent), factor: Number(e.dataset.factor), rate: Number(e.dataset.rate) } : null;
    }), 8000, 100);
    const modalText = modalShown ? await modal.innerText() : '';
    const factorText = (await page.locator('[data-testid=plotter-send-factor]').textContent().catch(() => '')) ?? '';
    const k = sum?.factor ?? 0;
    expect(
      `${area}: Advanced opens the dialog; trace, A–B and "reduce to 65 536" give a summary with the factor, the count and the rate`,
      [
        modalShown ? '' : 'no dialog',
        modalText.includes(W.title) && modalText.includes(W.abRadio) && modalText.includes(W.reduce) ? '' : `dialog "${modalText.slice(0, 200)}"`,
        sum ? '' : 'no summary with a factor',
        sum && sum.sent <= 65_536 && sum.sent === Math.ceil(abWant / k) ? '' : `summary ${sum?.sent} samples ×${k}, A–B ${abWant}`,
        sum && Math.abs(sum.rate - 1e6 / k) / (1e6 / k) < 1e-3 && digits(/^([\d\s  ]+)/.exec(sum.text)?.[1] ?? '') === sum.sent ? '' : `summary "${sum?.text}" rate ${sum?.rate}`,
        factorText.includes(`×${k}`) && digits(/([\d\s  ]+)$/.exec(factorText)?.[1] ?? '') === abWant ? '' : `factor line "${factorText}"`,
      ],
      `${sum?.text}; ${factorText}; A–B ${abWant} samples (${ca} to ${cb})`
    );
    toast = '';
    await page.click('[data-testid=plotter-send-go]');
    await watchToast(new RegExp(W.ab));
    const got3 = fft ? await waitFor(fft, async () => { const s = await received(fft); return W.decimated.test(s) ? s : null; }, 15000, 100) : null;
    const dm = got3 ? W.decimated.exec(got3) : null;
    const stored = await page.evaluate(() => sessionStorage.getItem('ys.plotter.sendFft.v1'));
    let kept = null;
    try { kept = JSON.parse(stored); } catch { /* checked below */ }
    expect(
      `${area}: Send delivers that count to the FFT page, whose note says decimated from the A–B count; the choices are kept for the session`,
      [
        (await shown(page, 'plotter-send-modal')) ? 'the dialog stayed open' : '',
        got3 && noteCount(got3) === sum?.sent && got3.includes(W.ab) ? '' : `FFT note "${got3}", want ${sum?.sent}`,
        dm && Number(dm[1]) === k && digits(dm[2]) === abWant ? '' : `decimation "${dm?.[0]}"`,
        kept && kept.range === 'ab' && kept.reduce === true && kept.reduceTo === '65536' ? '' : `session ${stored}`,
      ],
      `${got3}`
    );

    // 4. Quick afterwards (the key Q) sends the same A–B range, every sample; Shift+Q opens the dialog, Esc closes it.
    await blur(page);
    await page.mouse.move(5, 5);
    toast = '';
    await page.keyboard.press('q');
    const got4 = fft ? await waitFor(fft, async () => { const s = await received(fft); return s.includes(W.ab) && !W.decimated.test(s) ? s : null; }, 15000, 100) : null;
    await blur(page);
    await page.keyboard.press('Shift+Q');
    const kDialog = await modal.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
    const kRange = kDialog ? await page.locator('[data-testid=plotter-send-range-ab]').isChecked().catch(() => false) : false;
    await page.keyboard.press('Escape');
    const kClosed = await modal.waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false);
    // The site palette lists both with their keys.
    await blur(page);
    await page.keyboard.press('Control+k');
    const group = page.locator('[data-section=page]');
    const pal = await group.waitFor({ timeout: 3000 }).then(() => true, () => false);
    const palText = pal ? await waitFor(page, async () => { const s = await group.innerText(); return s.includes(W.keyAdv) ? s : null; }, 3000, 100) || await group.innerText() : '';
    await page.keyboard.press('Escape');
    expect(
      `${area}: Quick (key Q) then sends the same A–B range, every sample; Shift+Q opens the dialog on the kept choices, Esc closes it; the palette lists both with their keys`,
      [
        got4 && noteCount(got4) === abWant && new RegExp(nb ? 'alle ' : 'all ').test(got4) ? '' : `FFT note "${got4}", want all ${abWant}`,
        kDialog ? '' : 'Shift+Q opened no dialog',
        kRange ? '' : 'the dialog did not keep "between cursors A and B"',
        kClosed ? '' : 'Esc did not close the dialog',
        palText.includes(W.keyQuick) && palText.includes(W.keyAdv) && /\bQ\b/.test(palText) && palText.includes('Shift+Q') ? '' : `palette "${palText.slice(0, 120)}"`,
      ],
      `${got4}`
    );

    // 5. The FFT page closed: the next Quick opens a new one.
    await fft?.close();
    const fft2 = await newPageFrom(context, () => page.click('[data-testid=plotter-tb-send-quick]'));
    const got5 = fft2 ? await waitFor(fft2, async () => { const s = await received(fft2); return s.includes(W.from) ? s : null; }, 15000, 100) : null;
    expect(`${area}: with the FFT page closed, Quick opens a new one`, [fft2 ? '' : 'no new page opened', got5 && noteCount(got5) === abWant ? '' : `FFT note "${got5}"`], `${got5}`);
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
      await m.adv.click();
      const pop = page.locator('[data-testid=plotter-send-modal]');
      if (await pop.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
        if (first) await choose(page.locator('[data-testid=plotter-send-trace]'), first);
        await page.locator('[data-testid=plotter-send-range-all]').check().catch(() => {});
        await page.locator('[data-testid=plotter-send-keep]').check().catch(() => {});
      }
      // O1e: each send adds a dataset; wait for this one (the page's count of sends).
      const before = pages[0] ? Number((await shell(pages[0]))?.sends ?? 0) : 0;
      const t0 = await page.evaluate(() => performance.now());
      const w0 = Date.now();
      const go = () => (pop.isVisible().then((v) => (v ? page.click('[data-testid=plotter-send-go]') : null)));
      const fft = expectNew ? await newPageFrom(context, go, 60000) : (await go(), pages[0]);
      const opened = Date.now() - w0;
      if (fft && !pages.includes(fft)) pages.push(fft);
      const note1 = fft ? await waitFor(fft, async () => { const s = await received(fft); return /10.000.000/.test(s) ? s : null; }, 90000, 200) : null;
      const arrived = Date.now() - w0;
      // The analysis of the received record (Welch over every sample) in the FFT tool's worker.
      const res = fft ? await waitFor(fft, async () => { const d = await shell(fft); return d && Number(d.sends) > before && Number(d.full) === N && /from Plotter/.test(d.result) ? d : null; }, 120000, 200) : null;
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
  await pairFlow(browser, base, 'en');
  await runsFlow(browser, base, 'en');
  await whyFlow(browser, base, 'en');
  await bigFlow(browser, base);
}

export async function runSendfftNb(browser, base) {
  section('sendfft nb');
  await flow(browser, base, 'nb');
  await pairFlow(browser, base, 'nb');
  await runsFlow(browser, base, 'nb');
  await whyFlow(browser, base, 'nb');
}
