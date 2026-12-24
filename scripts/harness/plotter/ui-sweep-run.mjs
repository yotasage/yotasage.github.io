// BL765, in the areas "sweep" and "sweepnb": what reads a family of runs as one record reads one run, which is named and
// can be chosen. An ngspice .raw made here with three runs of 1000 samples 1 ms apart: v(sq) is a square wave of 10, 20 and
// 40 Hz from 0 V to 1, 2 and 3 V, v(sine) a sine of the same frequencies. The old page said 40 Hz and 98 % duty cycle for
// v(sq), whichever runs were shown, and a fundamental in the hundreds of hertz for v(sine).
// 1. Dock and chips: 10 Hz, 50 %, "run 1"; with run 3 chosen 40 Hz; one Undo: 10 Hz again.
// 2. Statistics: 1000 samples of the run, 3000 samples and the highest 3 V of the shown runs.
// 3. With the FFT inset on: the harmonic table's fundamental is the run's, and its heading names the run.
// BL769 (`shownRuns` below, English only), on v(dc) = 1, 2 and 3 V in the three runs and on v(sq):
// 4. Snapped to the closest trace, cursor A dragged along run 3's line reads 3 V and is named "run 3"; the old page read 1 V.
// 5. With run 3 hidden, Fit Y shows 1 to 2 V with its margin, and the histogram's table counts 2000 samples up to 2 V.
// 6. The eye's unit interval is that of the run measured: 100 ms, with run 3 chosen 25 ms, after Undo 100 ms.
import { expect } from './lib.mjs';
import { canvasBox, choose, closeArea, openArea, openFiles, readState, showFigure, waitFor, whenIdle } from './ui-lib.mjs';

const N = 1000;
const F = [10, 20, 40];

function family() {
  const text = F.map((f, k) => {
    const out = ['Title: runs', 'Date: Thu Dec 24 12:00:00  2026', 'Plotname: Transient Analysis', 'Flags: real', 'No. Variables: 4', `No. Points: ${N}`, 'Variables:', '\t0\ttime\ttime', '\t1\tv(sq)\tvoltage', '\t2\tv(sine)\tvoltage', '\t3\tv(dc)\tvoltage', 'Values:'];
    for (let i = 0; i < N; i++) {
      const t = i / 1000;
      out.push(`${i}\t${t.toExponential(15)}`, `\t${((t * f + 0.13) % 1 < 0.5 ? k + 1 : 0).toExponential(15)}`, `\t${((k + 1) * Math.sin(2 * Math.PI * f * t + 0.3)).toExponential(15)}`, `\t${(k + 1).toExponential(15)}`);
    }
    return `${out.join('\n')}\n`;
  }).join('');
  return { name: 'runs.raw', mimeType: 'application/octet-stream', buffer: Buffer.from(text) };
}

/** The page with the family open and the helpers both checks use. */
async function openFamily(browser, base, area, lang) {
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: lang === 'nb' ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
  const text = (sel) => page.locator(sel).first().innerText({ timeout: 1000 }).then((s) => s.replace(/\s+/g, ' ').trim(), () => '');
  const says = async (sel, re, ms = 10000) => ((await waitFor(page, async () => re.test(await text(sel)), ms, 100)) ? '' : `${sel} says "${await text(sel)}" for ${re}`);
  const tab = (id) => page.locator(`[data-testid=plotter-tab-${id}]:visible, [data-testid=plotter-status-tab-${id}]:visible`).first().click({ timeout: 8000 });
  const pick = async (label) => {
    // The state is the autosave, written a moment after the file opened.
    let st = null;
    const tr = await waitFor(page, async () => (st = await readState(page))?.traces?.find((t) => t.label.toLowerCase() === label), 8000, 100);
    if (!tr) throw new Error(`no trace ${label} among ${JSON.stringify(st?.traces?.map((t) => t.label))}`);
    await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
    await page.locator(`[data-trace-id="${tr.id}"] [data-testid=plotter-trace-inspect]`).first().click();
    return tr;
  };
  const open = async () => {
    const r = await openFiles(page, [family()], 30000);
    if (!r.done?.ok) throw new Error(`the file did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
  };
  return { context, page, text, says, tab, pick, open };
}

const WORDS = { en: { run: 'run 1', label: 'Run measured' }, nb: { run: 'run 1', label: 'Målt kjøring' } };

export async function measuredRun(browser, base, lang) {
  const area = lang === 'nb' ? 'sweepnb' : 'sweep';
  const { context, page, text, says, tab, pick, open } = await openFamily(browser, base, `${area}-run`, lang);
  try {
    await open();
    await pick('v(sq)');
    await tab('measurements');
    const tile = 'div[data-meas=freq]';
    const sel = page.locator('[data-testid=plotter-measured-run]');
    const first = [await says(tile, /\b10(\.0+)? Hz/), await says('div[data-meas=duty]', /\b50\.0%/), await says('[data-testid=plotter-chip-freq]', /\b10(\.0+)? Hz/), await says('[data-testid=plotter-chip-run]', /^run 1$/)];
    const label = (await page.locator('label', { hasText: WORDS[lang].label }).count()) > 0;
    expect(`${area}: the measurements of a family are those of its first run, which the dock and the chips name (BL765)`, [...first, label ? '' : `no "${WORDS[lang].label}"`], await text(tile));
    if (lang === 'nb') return;

    await choose(sel, '2');
    const third = [await says(tile, /\b40(\.0+)? Hz/), await says('[data-testid=plotter-chip-run]', /^run 3$/)];
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Control+z');
    const back = [await says(tile, /\b10(\.0+)? Hz/), await says('[data-testid=plotter-chip-run]', /^run 1$/)];
    expect(`${area}: another run chosen in the dock is measured, and one Undo goes back (BL765)`, [...third, ...back.map((b) => b && `after Undo: ${b}`)], 'run 3: 40 Hz, run 1: 10 Hz');

    await tab('stats');
    const stats = [await says('[data-testid=plotter-stats-all-count]', /3000$/), await says('[data-testid=plotter-stats-all-max]', /\b3(\.0+)? V$/), await says('[data-testid=plotter-stats-tiles]', /\b1000\b/)];
    expect(`${area}: the statistics are the run's, with the extremes and the count of every shown run beside them (BL765)`, stats, await text('[data-testid=plotter-stats-all-max]'));

    const sine = await pick('v(sine)');
    await choose(page.locator('[data-testid=plotter-measured-run]'), '1');
    await showFigure(page);
    await page.locator('[data-testid=plotter-mini-fft-toggle]').check();
    await waitFor(page, async () => (await readState(page))?.figure?.miniFft?.enabled === true, 8000, 100);
    const insetTrace = page.locator('[data-testid=plotter-mini-fft-trace]');
    if (await insetTrace.count()) await choose(insetTrace, sine.id);
    await tab('measurements');
    const f0 = await waitFor(page, async () => {
      const v = Number(await page.locator('[data-testid=plotter-harm-result]').getAttribute('data-f0', { timeout: 500 }).catch(() => null));
      return Math.abs(v - 20) < 0.1 ? v : 0;
    }, 15000, 100);
    expect(`${area}: the harmonic table reads the chosen run at its own rate and names it (BL765)`, [f0 ? '' : `the fundamental is ${await page.locator('[data-testid=plotter-harm-result]').getAttribute('data-f0', { timeout: 500 }).catch(() => 'missing')}, not 20 Hz`, await says('[data-testid=plotter-harm]', /\(run 2\)/)], `${f0} Hz`);
    const rows = () => page.locator('[data-testid=plotter-harm-result] tbody tr').count();
    const ten = await rows();
    await page.locator('[data-testid=plotter-harm-count]').fill('3');
    await page.keyboard.press('Enter');
    const three = await waitFor(page, async () => (await page.locator('[data-testid=plotter-harm]').getAttribute('aria-busy')) === 'false' && (await rows()) === 3, 10000, 100);
    expect(`${area}: the harmonic table lists as many harmonics as asked for`, [ten === 10 ? '' : `${ten} rows to begin with, not 10`, three ? '' : `${await rows()} rows with 3 asked for`], '10, then 3');
  } catch (e) {
    expect(`${area}: the run measured of a family (BL765)`, [String(e?.message ?? e).split('\n').slice(0, 4).join(' ')]);
  } finally {
    await closeArea(`${area}-run`, context, page);
  }
}

const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;

export async function shownRuns(browser, base) {
  const area = 'sweep';
  const { context, page, text, says, tab, pick, open } = await openFamily(browser, base, `${area}-shown`, 'en');
  const undo = async () => {
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Control+z');
  };
  try {
    await open();
    const dc = await pick('v(dc)');
    await tab('measurements');
    // Only v(dc) in view, so the closest trace is one of its three lines.
    for (const tr of (await readState(page)).traces) {
      if (tr.id !== dc.id) await page.locator(`[data-trace-id="${tr.id}"] button[aria-label^="Toggle"]`).first().click();
    }
    await waitFor(page, async () => (await readState(page))?.traces.filter((t) => t.visible).length === 1, 8000, 100);
    if (!(await readState(page)).cursors.enabled) await page.locator('[data-testid=plotter-toggle-ab]').first().click();
    await choose(page.locator('[data-testid=plotter-snap-select]'), 'closest');
    const c = await waitFor(page, async () => { const s = await readState(page); return s.cursors.enabled && s.cursors.snapMode === 'closest' ? s.cursors : null; }, 8000, 100);
    await whenIdle(page);
    const d = await page.evaluate(() => window.__plotter.domains());
    const box = await canvasBox(page);
    const [bx, by, bw, bh] = d.boxes[0];
    const px = (x) => box.x + bx + ((x - d.x[0]) / (d.x[1] - d.x[0])) * bw;
    const py = (y) => box.y + by + bh - ((y - d.y[0][0]) / (d.y[0][1] - d.y[0][0])) * bh;
    const dragTo = async (from, to, y) => {
      await page.mouse.move(px(from), py(y));
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(px(from + ((to - from) * i) / 8), py(y));
      await page.mouse.up();
    };
    const tile = '[data-testid=plotter-cursor-a-value]';
    await dragTo(c.a, 0.4, 3);
    const three = await says(tile, /\(run 3\).*\b3(\.0+)? V$/i);
    const saved = await waitFor(page, async () => (await readState(page)).cursors.aRun === 2, 5000, 100);
    await dragTo((await readState(page)).cursors.a, 0.6, 2);
    expect(`${area}: a cursor that snaps to a run's line reads that run and names it (BL769)`, [three, saved ? '' : 'the autosave does not hold the run', await says(tile, /\(run 2\).*\b2(\.0+)? V$/i)], await text(tile));

    await pick('v(dc)'); // the drag chose the cursor
    await page.locator('[data-testid=plotter-sweep-run-2]').click();
    await waitFor(page, async () => (await readState(page)).traces.find((t) => t.id === dc.id).sweepView?.hidden?.length === 1, 5000, 100);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('y');
    let lim = null;
    const fitted = await waitFor(page, async () => (lim = (await page.evaluate(() => window.__plotter.domains())).y[0]) && near(lim[0], 0.93, 1e-6) && near(lim[1], 2.07, 1e-6), 8000, 100);
    expect(`${area}: Fit Y fits the shown runs, not a hidden one (BL769)`, [fitted ? '' : `Y is ${JSON.stringify(lim)}, not [0.93, 2.07]`], '1 V to 2 V and 7 % on each side');

    await choose(page.locator('[data-testid=plotter-mode-select]'), 'histogram');
    const row = page.locator(`[data-testid=plotter-hist-stats-${dc.id}]`);
    await tab('measurements');
    const got = async () => row.evaluate((e) => [e.dataset.count, e.dataset.max, e.dataset.mean].map(Number), null, { timeout: 1000 }).catch((e) => [String(e.message).slice(0, 200)]);
    const counted = await waitFor(page, async () => { const g = await got(); return g[0] === 2000 && g[1] === 2 && near(g[2], 1.5, 1e-9); }, 10000, 100);
    const axis = await waitFor(page, async () => near((await page.evaluate(() => window.__plotter.domains())).x[1], 2, 0.2), 5000, 100);
    expect(`${area}: the histogram and its table count the shown runs (BL769)`, [counted ? '' : `count, max and mean are ${JSON.stringify(await got())}, not 2000, 2 and 1.5`, axis ? '' : 'the histogram reaches past 2 V'], '2000 samples, highest 2 V, mean 1.5 V');

    const sq = await pick('v(sq)');
    const eye = page.locator('[data-testid=plotter-eye-chip-ui]');
    await choose(page.locator('[data-testid=plotter-mode-select]'), 'line');
    await page.locator(`[data-trace-id="${sq.id}"] button[aria-label^="Toggle"]`).first().click();
    await choose(page.locator('[data-testid=plotter-mode-select]'), 'eye');
    await showFigure(page);
    const picker = page.locator('[data-testid=plotter-mode-trace]');
    await picker.waitFor({ timeout: 8000 });
    await choose(picker, sq.id);
    const ui = async (want) => {
      let v = null;
      const ok = await waitFor(page, async () => near((v = Number(await eye.getAttribute('data-ui', { timeout: 500 }).catch(() => null))), want, 1e-3 * want), 15000, 100);
      return ok ? '' : `the unit interval is ${v} s, not ${want} s`;
    };
    const one = await ui(0.1);
    await choose(page.locator('[data-testid=plotter-measured-run]'), '2');
    const again = await ui(0.025);
    await undo();
    expect(`${area}: the eye's unit interval is measured again for another run, and one Undo goes back (BL769)`, [one, again, (await ui(0.1)) && 'after Undo not 0.1 s'], '100 ms, run 3: 25 ms');
  } catch (e) {
    expect(`${area}: what reads the shown runs of a family (BL769)`, [String(e?.message ?? e).split('\n').slice(0, 4).join(' ')]);
  } finally {
    await closeArea(`${area}-shown`, context, page);
  }
}
