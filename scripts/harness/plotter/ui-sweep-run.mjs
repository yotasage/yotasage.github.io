// BL765, in the areas "sweep" and "sweepnb": what reads a family of runs as one record reads one run, which is named and
// can be chosen. An ngspice .raw made here with three runs of 1000 samples 1 ms apart: v(sq) is a square wave of 10, 20 and
// 40 Hz from 0 V to 1, 2 and 3 V, v(sine) a sine of the same frequencies. The old page said 40 Hz and 98 % duty cycle for
// v(sq), whichever runs were shown, and a fundamental in the hundreds of hertz for v(sine).
// 1. Dock and chips: 10 Hz, 50 %, "run 1"; with run 3 chosen 40 Hz; one Undo: 10 Hz again.
// 2. Statistics: 1000 samples of the run, 3000 samples and the highest 3 V of the shown runs.
// 3. With the FFT inset on: the harmonic table's fundamental is the run's, and its heading names the run.
import { expect } from './lib.mjs';
import { choose, closeArea, openArea, openFiles, readState, showFigure, waitFor, whenIdle } from './ui-lib.mjs';

const N = 1000;
const F = [10, 20, 40];

function family() {
  const text = F.map((f, k) => {
    const out = ['Title: runs', 'Date: Thu Dec 24 12:00:00  2026', 'Plotname: Transient Analysis', 'Flags: real', 'No. Variables: 3', `No. Points: ${N}`, 'Variables:', '\t0\ttime\ttime', '\t1\tv(sq)\tvoltage', '\t2\tv(sine)\tvoltage', 'Values:'];
    for (let i = 0; i < N; i++) {
      const t = i / 1000;
      out.push(`${i}\t${t.toExponential(15)}`, `\t${((t * f + 0.13) % 1 < 0.5 ? k + 1 : 0).toExponential(15)}`, `\t${((k + 1) * Math.sin(2 * Math.PI * f * t + 0.3)).toExponential(15)}`);
    }
    return `${out.join('\n')}\n`;
  }).join('');
  return { name: 'runs.raw', mimeType: 'application/octet-stream', buffer: Buffer.from(text) };
}

const WORDS = { en: { run: 'run 1', label: 'Run measured' }, nb: { run: 'run 1', label: 'Målt kjøring' } };

export async function measuredRun(browser, base, lang) {
  const area = lang === 'nb' ? 'sweepnb' : 'sweep';
  const { context, page } = await openArea(browser, base, `${area}-run`, { start: 'keep', prepare: lang === 'nb' ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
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
  try {
    const r = await openFiles(page, [family()], 30000);
    if (!r.done?.ok) throw new Error(`the file did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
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
  } catch (e) {
    expect(`${area}: the run measured of a family (BL765)`, [String(e?.message ?? e).split('\n').slice(0, 4).join(' ')]);
  } finally {
    await closeArea(`${area}-run`, context, page);
  }
}
