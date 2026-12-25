// BL754 and BL759, in the area "sweep": the fill between two traces of a family and its X-Y view are drawn run by run.
// An ngspice .raw made here with two runs over 0 … 1 s, whose levels leave the middle of the plot empty:
//   run 1: v(out) = 4 V over v(ref) = 3 V;  run 2: v(out) = 1 V over v(ref) = 0 V;  v(u) goes from 0 to 1 V in both.
// 1. Fill v(out) to v(ref): the bands 3 … 4 V and 0 … 1 V are filled and the middle is not. Taken as one record, the
//    outline went from each run's end to the next one's start, and the slanted stripe between the two bands was filled.
// 2. The X-Y view against v(u): level lines at 4, 3, 1 and 0 V, and nothing on the slanted lines that joined the runs.
// 3. Filled to a family of three runs, the Inspector says why nothing is filled, and the plot is what it was without a
//    fill; filled to v(ref) again, the sentence is gone.
import { expect } from './lib.mjs';
import { choose, closeArea, openArea, openFiles, readState, settle, showFigure, snap, waitFor, whenIdle } from './ui-lib.mjs';

const N = 21;

/** Runs as ngspice's `set appendwrite` writes them (ASCII): `cols` are [name, values of run k at t]. */
function raw(name, runs, cols) {
  const text = Array.from({ length: runs }, (_, k) => {
    const out = ['Title: levels', 'Date: Thu Dec 24 12:00:00  2026', 'Plotname: Transient Analysis', 'Flags: real', `No. Variables: ${1 + cols.length}`, `No. Points: ${N}`, 'Variables:', '\t0\ttime\ttime', ...cols.map(([n], i) => `\t${i + 1}\t${n}\tvoltage`), 'Values:'];
    for (let i = 0; i < N; i++) out.push(`${i}\t${(i / (N - 1)).toExponential(15)}`, ...cols.map(([, f]) => `\t${f(k, i / (N - 1)).toExponential(15)}`));
    return `${out.join('\n')}\n`;
  }).join('');
  return { name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) };
}
const LEVELS = raw('levels.raw', 2, [['v(out)', (k) => (k === 0 ? 4 : 1)], ['v(ref)', (k) => (k === 0 ? 3 : 0)], ['v(u)', (_, t) => t]]);
const THREE = raw('three.raw', 3, [['v(other)', (k) => 2 + 0.1 * k]]);

/** Of the snapshots `a` and `b` (null: none) in a box of ±3 CSS px about each point: the largest colour difference, or the largest colourfulness of `a`. */
const look = (page, a, b, pts) =>
  page.evaluate(([ka, kb, list]) => {
    const A = window.__snaps[ka];
    const B = kb ? window.__snaps[kb] : null;
    const cv = document.querySelector('[data-testid=plotter-canvas-stage] canvas');
    const s = cv.width / cv.getBoundingClientRect().width;
    return list.map(([px, py]) => {
      let most = 0;
      for (let y = Math.round((py - 3) * s); y <= (py + 3) * s; y++) {
        for (let x = Math.round((px - 3) * s); x <= (px + 3) * s; x++) {
          const i = (y * A.w + x) * 4;
          const p = [A.data[i], A.data[i + 1], A.data[i + 2]];
          const v = B ? Math.max(...p.map((c, ch) => Math.abs(c - B.data[i + ch]))) : Math.max(...p) - Math.min(...p);
          if (v > most) most = v;
        }
      }
      return most;
    });
  }, [a, b, pts]);

/** Canvas pixels of plot points in `lane`. */
async function placer(page, lane) {
  const dom = await page.evaluate(() => window.__plotter?.domains() ?? null);
  const [x0, y0, w, h] = dom.boxes[lane];
  const yd = dom.y[lane];
  return (list) => list.map(([x, y]) => [x0 + ((x - dom.x[0]) / (dom.x[1] - dom.x[0])) * w, y0 + h - ((y - yd[0]) / (yd[1] - yd[0])) * h]);
}

async function inspect(page, id) {
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  await page.locator(`[data-trace-id="${id}"] [data-testid=plotter-trace-inspect]`).first().click();
  await page.waitForSelector('[data-testid=plotter-inspector-fill]', { timeout: 8000 });
}

export async function sweepAreas(browser, base) {
  const { context, page } = await openArea(browser, base, 'sweep-areas', { start: 'keep' });
  try {
    for (const f of [LEVELS, THREE]) {
      const r = await openFiles(page, [f], 30000);
      if (!r.done?.ok) throw new Error(`${f.name} did not open: ${JSON.stringify(r.done)}`);
    }
    const all = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.length === 4 ? s : null; }, 8000, 200);
    if (!all) throw new Error('not four traces');
    const id = Object.fromEntries(all.traces.map((t) => [t.label.toLowerCase(), t]));
    // One lane for the three of the family; the other family out of the picture.
    const lane = id['v(out)'].subplot ?? 0;
    if ([id['v(ref)'], id['v(u)']].some((t) => (t.subplot ?? 0) !== lane)) throw new Error('the family is not in one lane');
    const fill = page.locator('[data-testid=plotter-inspector-fill]');
    const fillTo = async (key) => {
      const before = await readState(page);
      await choose(fill, id[key].id);
      const s = await settle(page, before, (x) => x.traces.find((t) => t.id === id['v(out)'].id)?.fillBetweenTraceId === id[key].id, 8000);
      if (!s.ok) throw new Error(`the fill to ${key} was not set`);
      await whenIdle(page);
    };
    await inspect(page, id['v(out)'].id);
    await snap(page, 'bare');

    await fillTo('v(ref)');
    await snap(page, 'filled');
    let at = await placer(page, lane);
    const [bandA, bandB, ...middle] = await look(page, 'filled', 'bare', at([[0.3, 3.5], [0.7, 0.6], [0.5, 2], [0.35, 1.5], [0.65, 2.5]]));
    expect('sweep: the fill between two traces of a family is a band per run, nothing between the runs (BL754)', [
      bandA > 10 ? '' : `run 1's band is not filled (${bandA})`,
      bandB > 10 ? '' : `run 2's band is not filled (${bandB})`,
      ...middle.map((v, i) => (v <= 2 ? '' : `filled between the runs, point ${i + 1} (${v})`)),
    ], `bands ${bandA} and ${bandB}, between them ${middle.join(', ')}`);

    // 3. A family of three runs: nothing filled, and why.
    await fillTo('v(other)');
    const why = page.locator('[data-testid=plotter-inspector-fill-apart]');
    const said = (await why.innerText({ timeout: 4000 }).catch(() => '')).trim();
    await snap(page, 'apart');
    const left = await look(page, 'apart', 'bare', at([[0.3, 3.5], [0.7, 0.6], [0.5, 2]]));
    await fillTo('v(ref)');
    const gone = (await why.count()) === 0;
    expect('sweep: a fill to a family of other runs is left out, and the Inspector says why (BL759)', [
      /families of different runs/.test(said) ? '' : `it says "${said}"`,
      left.every((v) => v <= 2) ? '' : `the plot changed: ${left}`,
      gone ? '' : 'the sentence stays with the same runs',
    ], said);

    // 2. X-Y against v(u).
    await choose(page.locator('[data-testid=plotter-mode-select]'), 'xy');
    await showFigure(page);
    const source = page.locator('[data-testid=plotter-xy-source]');
    await source.waitFor({ state: 'visible', timeout: 8000 });
    // In place first: a list open while the panel still scrolls closes itself.
    await source.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await choose(source, id['v(u)'].id);
    await waitFor(page, async () => (await readState(page))?.figure?.xyXTraceId === id['v(u)'].id, 8000, 100);
    await snap(page, 'xy');
    at = await placer(page, lane);
    // On v(out)'s way from run 1's end (1, 4) to run 2's start (0, 1), away from the grid lines.
    const [l1, l2, ...joins] = await look(page, 'xy', null, at([[0.3, 4], [0.3, 1], [0.25, 1.75], [0.45, 2.35], [0.55, 2.65]]));
    expect('sweep: the X-Y view of a family is a curve per run, no line from one run to the next (BL754)', [
      l1 > 40 ? '' : `run 1's curve is not there (${l1})`,
      l2 > 40 ? '' : `run 2's curve is not there (${l2})`,
      ...joins.map((v, i) => (v <= 20 ? '' : `a line between the runs, point ${i + 1} (${v})`)),
    ], `curves ${l1} and ${l2}, between them ${joins.join(', ')}`);
  } catch (e) {
    expect('sweep: fills and the X-Y view of a family (BL754)', [String(e?.message ?? e).split('\n').slice(0, 4).join(' ')]);
  } finally {
    await closeArea('sweep-areas', context, page);
  }
}
