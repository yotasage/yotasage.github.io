// B-PAN-FILL (BL759): the pan frame of two families of runs with the area between them filled run by run (BL754),
// beside the same frame without the fill. An ngspice-style binary .raw made here once (fixtures/out/): `runs` runs of
// 10 000 samples over 0 … 1 ms, v(ref) a damped sine whose decay is the run's, v(out) the same 0.2 V higher, so every
// run fills a band of its own. The two are measured in turns (without, with, without, with), and `core` is the data
// worker's own time per frame, where the base frame is drawn.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { OUT } from './lib.mjs';
import { CANVAS, INSPECTOR_OPEN, LAYOUT_KEY, ROUTE, START, choose, openFiles, readState, waitFor, whenIdle } from './ui-lib.mjs';
import { driveFrames, frameStats } from './perf-lib.mjs';

const N = 10000;

function fixture(runs) {
  const file = join(OUT, `gen-runs-${runs}x10k.raw`);
  if (existsSync(file)) return file;
  const head = Buffer.from(`Title: filled runs\nDate: Thu Dec 24 12:00:00  2026\nPlotname: Transient Analysis\nFlags: real\nNo. Variables: 3\nNo. Points: ${N}\nVariables:\n\t0\ttime\ttime\n\t1\tv(ref)\tvoltage\n\t2\tv(out)\tvoltage\nBinary:\n`, 'latin1');
  const parts = [];
  for (let k = 0; k < runs; k++) {
    const v = new Float64Array(3 * N);
    const tau = 1e-4 * (1 + (4 * k) / runs);
    for (let i = 0; i < N; i++) {
      const t = (1e-3 * i) / (N - 1);
      const y = 2 * Math.exp(-t / tau) * Math.sin(2 * Math.PI * 2e4 * t) + (3 * k) / runs;
      v.set([t, y, y + 0.2], 3 * i);
    }
    parts.push(head, Buffer.from(v.buffer));
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat(parts));
  return file;
}

/** `{ off, on }`: `frameStats` without and with the fill, each over two passes of `frames` pan frames. */
export async function fillFrames(page, base, runs, frames = 60) {
  const file = fixture(runs);
  await page.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch { /* opaque origin */ } }, [LAYOUT_KEY, INSPECTOR_OPEN]);
  await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector(START, { timeout: 20000 });
  const r = await openFiles(page, [file], 60000);
  if (!r.done?.ok) throw new Error(`not opened: ${JSON.stringify(r.done)}`);
  await page.waitForSelector(CANVAS, { timeout: 20000 });
  const st = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.length === 2 ? s : null; }, 15000, 200);
  if (!st) throw new Error('not two traces');
  const [ref, out] = ['v(ref)', 'v(out)'].map((l) => st.traces.find((t) => t.label.toLowerCase() === l)?.id);
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  await page.locator(`[data-trace-id="${out}"] [data-testid=plotter-trace-inspect]`).first().click();
  const fill = page.locator('[data-testid=plotter-inspector-fill]');
  await fill.waitFor({ timeout: 10000 });
  // In place first: a list open while the panel still scrolls closes itself.
  await fill.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const all = { off: [], on: [] };
  for (const k of ['off', 'on', 'off', 'on']) {
    await choose(fill, k === 'on' ? ref : '');
    const want = k === 'on' ? ref : null;
    if (!(await waitFor(page, async () => ((await readState(page))?.traces.find((t) => t.id === out)?.fillBetweenTraceId ?? null) === want, 15000, 200))) throw new Error(`the fill was not turned ${k}`);
    await whenIdle(page, 30000);
    all[k].push(await driveFrames(page, 'pan', frames, 40000));
  }
  const both = (rs) => frameStats({ n: rs.reduce((a, x) => a + x.n, 0), work: rs.flatMap((x) => x.work), raf: rs.flatMap((x) => x.raf), core: rs.flatMap((x) => x.core), wallMs: rs.reduce((a, x) => a + x.wallMs, 0), host: rs[0].host });
  return { off: both(all.off), on: both(all.on) };
}
