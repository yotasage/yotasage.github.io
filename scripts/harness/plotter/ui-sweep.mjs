// N2b (BL221): families of runs on the page. Area "sweep" (and "sweepnb", the main flow in Norwegian):
// - LTspice's `.step` file (R = 1k, 2k, 4.7k, 10k; made by `npm run real`, fixtures/out/real) opened with its `.log`
//   is one family: Inspector › Runs lists 4 runs with the `.log`'s values (read here on its own), coloured by `r`.
// - Each run is drawn on its own: on the canvas, in the V(out) lane at t = 1 ms, no trace pixel sits where the line
//   from one run's end (t = 4 ms) back to the next run's start (t = 0, 0 V) would pass, while the 10k run's own line
//   is there a little higher (the control).
// - The envelope band: the box turns it on, the core's answer (through the harness hook) equals a brute-force min and
//   max of the runs computed here from the file, the band is drawn, Undo turns it off.
// - The run table in the dock's Measurements tab: 4 rows whose values equal `computeWaveformMeasurements` per run
//   here; Copy table gives tab-separated text; hiding a run leaves 3 rows, Undo brings it back.
// - The `.raw` alone (English only): runs named run 1…4. Join as family (English only): four synthetic RC files
//   (fixtures/sweeps.mjs) joined into one family of 4 runs, the files' own traces hidden, Undo shows them again.
// - A family beside a plain trace on another X (English only, BL752): the CSV as downloaded, with either file first, and
//   the formula `V(out) - probe` typed into the Calculator, against the runs of the file and a tent known by hand.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedLoad from '../../../lib/plotter/worker/load.ts';
import * as importedMeas from '../../../lib/plotter/measurements.ts';
import * as importedSweep from '../../../lib/waveforms/spiceSweep.ts';
import * as importedAxis from '../../../lib/plotter/data/timeAxis.ts';
import { separateRaws } from './fixtures/sweeps.mjs';
import { formulaErrors } from './ui-formula-errors.mjs';
import { sweepAreas } from './ui-sweep-areas.mjs';
import { measuredRun, shownRuns } from './ui-sweep-run.mjs';
import { REAL, expect, section, skip } from './lib.mjs';
import { closeArea, diffBox, openArea, openFiles, readState, settle, snap, waitFor, whenIdle } from './ui-lib.mjs';

const unwrap = (m) => m.default ?? m;
const L = unwrap(importedLoad);
const M = unwrap(importedMeas);
const SW = unwrap(importedSweep);
const AX = unwrap(importedAxis);

const RAW = 'ltspice_step4.raw';
const LOG = 'ltspice_step4.log';
const file = (f) => ({ name: f, mimeType: 'application/octet-stream', buffer: readFileSync(join(REAL, f)) });
const has = (f) => {
  try {
    readFileSync(join(REAL, f));
    return true;
  } catch {
    return false;
  }
};

/** The family read here, with its `.log`: X, V(out) and the runs. */
async function reference() {
  const b = (f) => { const x = readFileSync(join(REAL, f)); return x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength); };
  const pd = await L.loadDataset({ name: RAW, data: b(RAW), precision: 'f64', companion: { name: LOG, data: b(LOG) } });
  const x = AX.axisTimes(pd.time);
  const y = Float64Array.from(pd.channels.find((c) => c.name === 'V(out)').values);
  return { x, y, runs: pd.sweep.runs };
}

/** Brute force: at each X of `gx`, min and max over the runs whose X span covers it (straight line between samples). */
function bruteEnvelope(gx, x, y, runs) {
  const min = new Float64Array(gx.length).fill(Infinity);
  const max = new Float64Array(gx.length).fill(-Infinity);
  const count = new Uint32Array(gx.length);
  for (const r of runs) {
    const rx = x.subarray(r.start, r.start + r.count);
    const ry = y.subarray(r.start, r.start + r.count);
    let j = 0;
    for (let g = 0; g < gx.length; g++) {
      const v = gx[g];
      if (v < rx[0] || v > rx[rx.length - 1]) continue;
      while (j < rx.length - 1 && rx[j + 1] < v) j++;
      const vals = [];
      for (let i = j; i < rx.length && rx[i] <= v; i++) if (rx[i] === v) vals.push(ry[i]);
      if (vals.length === 0) {
        const a = rx[j] <= v ? j : j - 1;
        const b2 = a + 1;
        vals.push(ry[a] + ((ry[b2] - ry[a]) * (v - rx[a])) / (rx[b2] - rx[a]));
      }
      for (const w of vals) {
        if (w < min[g]) min[g] = w;
        if (w > max[g]) max[g] = w;
      }
      count[g]++;
    }
  }
  return { min, max, count };
}

async function openMeasurements(page) {
  if (await page.locator('[data-testid=plotter-tab-measurements]').isVisible().catch(() => false)) await page.click('[data-testid=plotter-tab-measurements]');
  else await page.click('[data-testid=plotter-status-tab-measurements]');
}

async function inspect(page, id) {
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  await page.locator(`[data-trace-id="${id}"] [data-testid=plotter-trace-inspect]`).first().click();
  await page.waitForSelector('[data-testid=plotter-sweep-runs]', { timeout: 8000 });
}

/** Trace-coloured pixels (channel spread > 40) of the stage (base and overlay canvases) in a box of CSS pixels. */
async function chromaIn(page, x0, x1, y0, y1) {
  await whenIdle(page);
  return page.evaluate(([a, b, c, d]) => {
    const cs = [...document.querySelectorAll('[data-testid=plotter-canvas-stage] canvas')].slice(0, 2);
    const sx = cs[0].width / cs[0].getBoundingClientRect().width;
    const X0 = Math.floor(Math.min(a, b) * sx), Y0 = Math.floor(Math.min(c, d) * sx);
    const w = Math.max(1, Math.ceil(Math.abs(b - a) * sx)), h = Math.max(1, Math.ceil(Math.abs(d - c) * sx));
    const out = new Float64Array(w * h * 4);
    for (const cv of cs) {
      const px = cv.getContext('2d').getImageData(X0, Y0, w, h).data;
      for (let i = 0; i < px.length; i += 4) {
        const al = px[i + 3] / 255;
        if (al === 0) continue;
        for (let ch = 0; ch < 3; ch++) out[i + ch] = px[i + ch] * al + out[i + ch] * (1 - al);
      }
    }
    let n = 0;
    for (let i = 0; i < out.length; i += 4) if (Math.max(out[i], out[i + 1], out[i + 2]) - Math.min(out[i], out[i + 1], out[i + 2]) > 40) n++;
    return n;
  }, [x0, x1, y0, y1]);
}

async function flow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'sweepnb' : 'sweep';
  section(`${area}: families of runs (N2b)`);
  if (!has(RAW) || !has(LOG)) {
    skip(area, `${RAW} or ${LOG} missing in fixtures/out/real (npm run real makes them with LTspice)`);
    return;
  }
  const ref = await reference();
  const steps = SW.parseStepLog(readFileSync(join(REAL, LOG)));
  const wantLabels = steps.rows.map((v, i) => SW.runLabelOf(steps.params, v, i));
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
  try {
    const r = await openFiles(page, [file(RAW), file(LOG)], 30000);
    if (!r.done?.ok) throw new Error(`the family did not open: ${JSON.stringify(r.done)}`);
    const st0 = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.some((t) => t.label === 'V(out)') ? s : null; }, 8000, 200);
    const vout = st0.traces.find((t) => t.label === 'V(out)');
    await inspect(page, vout.id);
    const runs = await page.locator('[data-testid=plotter-sweep-runs]').evaluate((e) => ({ n: Number(e.dataset.runs), shown: Number(e.dataset.shown), by: e.dataset.colorby, text: e.innerText, labels: [...e.querySelectorAll('li')].map((li) => li.innerText.trim()) }));
    const word = nb ? 'kjøringer vises' : 'runs shown';
    expect(`${area}: the .raw with its .log opens as one family with the .log's parameter values`, [
      runs.n === 4 ? '' : `${runs.n} runs`,
      runs.by === 'r' ? '' : `coloured by ${runs.by}`,
      JSON.stringify(runs.labels) === JSON.stringify(wantLabels) ? '' : `labels ${JSON.stringify(runs.labels)} vs ${JSON.stringify(wantLabels)}`,
      runs.text.includes(word) ? '' : `no "${word}"`,
      st0.traces.filter((t) => t.datasetId === vout.datasetId).length >= 2 ? '' : 'one trace per channel',
    ], runs.labels.join(', '));

    // Runs drawn on their own: the V(out) lane at t = 1 ms.
    const dom = await page.evaluate(() => window.__plotter?.domains() ?? null);
    const lane = vout.subplot ?? 0;
    const box = dom?.boxes?.[lane];
    const yd = dom?.y?.[lane];
    if (!box || !yd) throw new Error(`no lane ${lane} in ${JSON.stringify(dom)}`);
    const [bx, by, bw, bh] = box;
    const pxX = (t) => bx + ((t - dom.x[0]) / (dom.x[1] - dom.x[0])) * bw;
    const pxY = (v) => by + bh - ((v - yd[0]) / (yd[1] - yd[0])) * bh;
    const t1 = 1e-3;
    // The join from (4 ms, the run's last value) to (0, 0) at t = 1 ms: a quarter of the last value; every run's own line is at ≥ 0.095 V there.
    const lasts = ref.runs.map((rr) => ref.y[rr.start + rr.count - 1]);
    const joinY = Math.max(...lasts.map((v) => v * (t1 / 4e-3)));
    const gapTop = pxY(0.07);
    const gapBottom = pxY(Math.max(0.004, joinY + 0.002));
    const inGap = await chromaIn(page, pxX(t1) - 2, pxX(t1) + 2, gapTop, gapBottom);
    const y10k = 1 - Math.exp(-t1 / (1e4 * 1e-7));
    const control = await chromaIn(page, pxX(t1) - 2, pxX(t1) + 2, pxY(y10k) - 4, pxY(y10k) + 4);
    expect(`${area}: each run is drawn on its own (no line back from a run's end to the next run's start)`, [
      inGap === 0 ? '' : `${inGap} trace pixels where a joining line would be (${gapTop.toFixed(0)}–${gapBottom.toFixed(0)} px)`,
      control > 0 ? '' : `no pixel of the 10k run at ${y10k.toFixed(3)} V (control; lane ${lane} box ${box.map((v) => v.toFixed(0))} y ${yd.map((v) => v.toFixed(3))} x ${dom.x.map((v) => v.toExponential(2))})`,
    ], `t = 1 ms: ${inGap} px in the gap, ${control} px on the 10k run`);

    // BL234: the hover reads the run whose line is under the pointer: at t = 1 ms, the pointer on each run's own
    // line in turn, the core's answer for V(out) against that run's samples (interpolated within the run).
    const runAt = (rr, t) => {
      let i = rr.start + 1;
      while (i < rr.start + rr.count - 1 && ref.x[i] < t) i++;
      return ref.y[i - 1] + ((ref.y[i] - ref.y[i - 1]) * (t - ref.x[i - 1])) / (ref.x[i] - ref.x[i - 1]);
    };
    const hoverBad = [];
    const hoverSaid = [];
    for (const [k, rr] of ref.runs.entries()) {
      const want = runAt(rr, t1);
      const reply = await page.evaluate(([x, y]) => window.__plotter.hover(x, y), [pxX(t1), pxY(want)]);
      const got = reply?.samples?.find((x) => x.traceId === vout.id)?.y;
      // The pointer's X is a whole pixel's worth of time off at most: the run's slope there times that.
      const tol = Math.abs(runAt(rr, t1 + (dom.x[1] - dom.x[0]) / bw) - want) + 1e-6;
      hoverSaid.push(`${wantLabels[k]}: ${Number(got).toFixed(4)}`);
      if (!(Math.abs(got - want) <= tol)) hoverBad.push(`on ${wantLabels[k]} the hover reads ${got}, the run has ${want.toFixed(5)} V (±${tol.toExponential(1)})`);
    }
    expect(`${area}: the hover reads the run under the pointer (each run on its own, BL234)`, hoverBad, hoverSaid.join(', '));

    // The envelope band.
    let before = await readState(page);
    await snap(page, 'envOff');
    await page.click('[data-testid=plotter-sweep-envelope]');
    const s1 = await settle(page, before, (s) => s.traces.find((t) => t.id === vout.id)?.sweepView?.envelope === true);
    await waitFor(page, async () => (await page.locator('[data-testid=plotter-sweep-envelope-busy]').count()) === 0, 15000, 100);
    const env = await page.evaluate(([id, ds]) => window.__plotter.analyse({ kind: 'sweepEnvelope', traceId: id, range: null }, ds), [vout.id, vout.datasetId]);
    const bf = bruteEnvelope(Float64Array.from(env.x), ref.x, ref.y, ref.runs);
    let worst = 0;
    let badCount = 0;
    for (let i = 0; i < env.x.length; i++) {
      if (env.count[i] !== bf.count[i]) badCount++;
      worst = Math.max(worst, Math.abs(env.min[i] - bf.min[i]), Math.abs(env.max[i] - bf.max[i]));
    }
    await whenIdle(page);
    await snap(page, 'envOn');
    const band = await diffBox(page, 'envOff', 'envOn', 30);
    expect(`${area}: the envelope band equals a brute-force min and max across the runs and is drawn`, [
      s1.ok ? '' : 'the box did not turn the envelope on',
      env.x.length > 100 ? '' : `${env.x.length} grid points`,
      badCount === 0 ? '' : `${badCount} counts differ`,
      worst <= 1e-9 ? '' : `largest difference ${worst}`,
      band.count > 2000 ? '' : `the band changes ${band.count} px`,
    ], `${env.x.length} grid points, largest difference ${worst.toExponential(1)}; the band changes ${band.count} px`);
    before = await readState(page);
    await page.keyboard.press('Control+z');
    const s2 = await settle(page, before, (s) => !s.traces.find((t) => t.id === vout.id)?.sweepView?.envelope);
    expect(`${area}: Undo turns the envelope band off`, [s2.ok ? '' : 'still on'], '');

    // The run table.
    await openMeasurements(page);
    await page.waitForSelector('[data-testid=plotter-sweep-table][data-rows="4"]', { timeout: 15000 });
    const table = await page.locator('[data-testid=plotter-sweep-table] tbody tr').evaluateAll((trs) => trs.map((tr) => ({ run: Number(tr.dataset.run), cells: Object.fromEntries([...tr.querySelectorAll('td[data-col]')].map((td) => [td.dataset.col, td.dataset.v])) })));
    const KEYS = { low: 'lowLevel', high: 'highLevel', amplitude: 'amplitude', rise: 'riseTime1090', fall: 'fallTime9010', frequency: 'frequency', overshoot: 'overshootPct', settling: 'settlingTime' };
    const tp = [];
    for (const row of table) {
      const rr = ref.runs[row.run];
      const m = M.computeWaveformMeasurements(ref.x.subarray(rr.start, rr.start + rr.count), ref.y.subarray(rr.start, rr.start + rr.count));
      for (const [col, k] of Object.entries(KEYS)) {
        const want = m?.[k] ?? null;
        const got = row.cells[col] === 'null' || row.cells[col] === '' ? null : Number(row.cells[col]);
        const ok = want === null ? got === null : got !== null && Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want));
        if (!ok) tp.push(`run ${row.run} ${col}: ${got} vs ${want}`);
      }
    }
    await page.click('[data-testid=plotter-sweep-copy]');
    await page.waitForSelector('[data-testid=plotter-sweep-copied]', { timeout: 4000 }).catch(() => {});
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    const lines = clip.replace(/[\r\n]+$/, '').split(/\r?\n/);
    expect(`${area}: the run table equals computeWaveformMeasurements per run, and copies as tab-separated text`, [
      table.length === 4 ? '' : `${table.length} rows`,
      ...tp.slice(0, 6),
      lines.length === 5 && lines.every((l) => l.split('\t').length === lines[0].split('\t').length) ? '' : `clipboard: ${lines.length} lines, fields ${lines.map((l) => l.split('	').length).join(' ')}: ${JSON.stringify(clip.slice(-160))}`,
      lines[0]?.split('\t')[1] === 'r' ? '' : `header ${lines[0]}`,
    ], `${table.length} rows × ${Object.keys(KEYS).length} measurements; ${lines.length} lines copied`);

    // Hide a run: 3 rows, Undo: 4 again.
    before = await readState(page);
    await page.click('[data-testid=plotter-sweep-run-1]');
    const s3 = await settle(page, before, (s) => JSON.stringify(s.traces.find((t) => t.id === vout.id)?.sweepView?.hidden) === '[1]');
    const three = await waitFor(page, async () => (await page.locator('[data-testid=plotter-sweep-table][data-rows="3"]').count()) > 0, 10000, 100);
    before = await readState(page);
    await page.keyboard.press('Control+z');
    const s4 = await settle(page, before, (s) => !s.traces.find((t) => t.id === vout.id)?.sweepView?.hidden);
    const four = await waitFor(page, async () => (await page.locator('[data-testid=plotter-sweep-table][data-rows="4"]').count()) > 0, 10000, 100);
    expect(`${area}: hiding a run leaves it out of the table, one Undo brings it back`, [s3.ok ? '' : 'run 2 not hidden', three ? '' : 'the table did not drop to 3 rows', s4.ok ? '' : 'Undo left it hidden', four ? '' : 'the table did not come back to 4 rows'], '');
  } finally {
    await closeArea(area, context, page);
  }
  if (nb) return;

  // The .raw alone: runs numbered.
  {
    const { context, page } = await openArea(browser, base, 'sweep-raw', { start: 'keep' });
    try {
      const r = await openFiles(page, [file(RAW)], 30000);
      if (!r.done?.ok) throw new Error(`the .raw did not open: ${JSON.stringify(r.done)}`);
      const st = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.some((t) => t.label === 'V(out)') ? s : null; }, 8000, 200);
      await inspect(page, st.traces.find((t) => t.label === 'V(out)').id);
      const labels = await page.locator('[data-testid=plotter-sweep-runs] li').allInnerTexts();
      expect('sweep: the .raw alone opens as a family of numbered runs', [JSON.stringify(labels.map((s) => s.trim())) === JSON.stringify(['run 1', 'run 2', 'run 3', 'run 4']) ? '' : `labels ${JSON.stringify(labels)}`], labels.join(', '));
    } finally {
      await closeArea('sweep-raw', context, page);
    }
  }

  // Join as family.
  {
    const { context, page } = await openArea(browser, base, 'sweep-join', { start: 'keep' });
    try {
      const files = separateRaws().map((f) => ({ name: f.name, mimeType: 'application/octet-stream', buffer: Buffer.from(f.bytes) }));
      const r = await openFiles(page, files, 30000);
      if (!r.done?.ok) throw new Error(`the files did not open: ${JSON.stringify(r.done)}`);
      await waitFor(page, async () => (await page.locator('[data-testid=plotter-sweep-join]').count()) > 0, 8000, 100);
      const before = await readState(page);
      await page.click('[data-testid=plotter-sweep-join]');
      const s1 = await settle(page, before, (s) => s.traces.some((t) => t.datasetId && !before.traces.some((b) => b.datasetId === t.datasetId)), 6000);
      const fresh = s1.state.traces.filter((t) => !before.traces.some((b) => b.datasetId === t.datasetId));
      const oldShown = s1.state.traces.filter((t) => before.traces.some((b) => b.id === t.id) && t.visible).length;
      let n = 0;
      if (fresh[0]) {
        await inspect(page, fresh.find((t) => t.visible)?.id ?? fresh[0].id);
        n = Number(await page.locator('[data-testid=plotter-sweep-runs]').getAttribute('data-runs'));
      }
      const b2 = await readState(page);
      await page.keyboard.press('Control+z');
      const s2 = await settle(page, b2, (s) => s.traces.filter((t) => before.traces.some((b) => b.id === t.id) && t.visible).length === before.traces.filter((t) => t.visible).length);
      expect('sweep: Join as family joins four files into one family of four runs, with one Undo', [
        s1.ok && fresh.length > 0 ? '' : 'no family traces',
        n === 4 ? '' : `${n} runs`,
        oldShown === 0 ? '' : `${oldShown} traces of the files still shown`,
        s2.ok ? '' : 'Undo did not show the files again',
      ], `${fresh.length} family traces, ${n} runs`);
    } finally {
      await closeArea('sweep-join', context, page);
    }
  }

  for (const familyFirst of [true, false]) await besidePlain(browser, base, ref, wantLabels, familyFirst);
}

/** The plain record: 0 V at 0 ms, 3 V at 1.5 ms, 0 V at 4 ms. */
const probe = (t) => (t <= 1.5e-3 ? t / 0.5e-3 : (4e-3 - t) / (2.5e-3 / 3));
const PROBE = { name: 'probe.csv', mimeType: 'text/csv', buffer: Buffer.from('time [s],probe [V]\n0,0\n0.0015,3\n0.004,0\n') };

/** BL752: the family and the plain record opened in either order, `V(out) - probe` made in the Calculator, the CSV. */
async function besidePlain(browser, base, ref, labels, familyFirst) {
  const name = `sweep: the family ${familyFirst ? 'before' : 'after'} a plain trace`;
  const { context, page } = await openArea(browser, base, `sweep-beside-${familyFirst ? 1 : 2}`, { start: 'keep' });
  try {
    for (const files of familyFirst ? [[file(RAW), file(LOG)], [PROBE]] : [[PROBE], [file(RAW), file(LOG)]]) {
      const n = (await readState(page))?.traces?.length ?? 0;
      const r = await openFiles(page, files, 30000);
      if (!r.done?.ok) throw new Error(`${files[0].name} did not open: ${JSON.stringify(r.done)}`);
      if (!(await waitFor(page, async () => ((await readState(page))?.traces?.length ?? 0) > n, 8000, 200))) throw new Error(`${files[0].name} added no trace`);
    }
    await page.getByRole('tab', { name: 'Calculator' }).click();
    const expr = page.locator('[data-testid=plotter-calc-expr]');
    const before = await readState(page);
    await expr.fill('"V(out)" - probe');
    await expr.press('Enter');
    const st = await settle(page, before, (s) => s.traces.some((t) => t.expression === '"V(out)" - probe'), 8000);
    const vout = st.state.traces.find((t) => t.label === 'V(out)');
    const diff = st.state.traces.find((t) => t.expression === '"V(out)" - probe');
    await page.click('[data-testid=plotter-open-export]');
    await page.click('[data-testid=export-fmt-csv]');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-testid=export-download-btn]')]);
    const lines = readFileSync(await dl.path(), 'utf8').trimEnd().split(/\r?\n/);
    const rows = lines.map((l) => l.split(','));
    // The formula's own name has quotation marks, so its header is a quoted field.
    const head = [...lines[0].matchAll(/(?:"((?:[^"]|"")*)"|([^,]*))(?:,|$)/g)].map((m) => m[1]?.replaceAll('""', '"') ?? m[2]);
    const col = (h) => rows.slice(1).map((r) => Number(r[head.indexOf(h)]));
    const bad = [st.ok ? '' : 'no formula trace', diff && diff.datasetId === vout?.datasetId ? '' : 'the formula is not on the family'];
    let worst = 0;
    const near = (what, got, want) => {
      worst = Math.max(worst, got === got ? Math.abs(got - want) : Infinity);
      if (!(Math.abs(got - want) <= 1e-9) && bad.length < 8) bad.push(`${what}: ${got} for ${want}`);
    };
    if (familyFirst) {
      if (rows.length !== 1 + ref.x.length || !head.includes('probe')) bad.push(`${rows.length - 1} rows, columns ${head}`);
      const [p, v, d] = [col('probe'), col('V(out)'), col(diff?.label)];
      for (let i = 0; i < ref.x.length; i++) {
        near(`probe, row ${i + 1}`, p[i], probe(ref.x[i]));
        near(`V(out), row ${i + 1}`, v[i], ref.y[i]);
        near(`V(out) - probe, row ${i + 1}`, d[i], ref.y[i] - probe(ref.x[i]));
      }
    } else {
      const want = [0, 1.5e-3, 4e-3];
      if (rows.length !== 4) bad.push(`${rows.length - 1} rows`);
      ref.runs.forEach((rr, k) => {
        const at = (t, y) => {
          let i = rr.start + 1;
          while (i < rr.start + rr.count - 1 && ref.x[i] < t) i++;
          return y(i - 1) + ((y(i) - y(i - 1)) * (Math.min(t, ref.x[rr.start + rr.count - 1]) - ref.x[i - 1])) / (ref.x[i] - ref.x[i - 1]);
        };
        if (!head.includes(`V(out) ${labels[k]}`)) return bad.push(`no column "V(out) ${labels[k]}" in ${head}`);
        want.forEach((t, i) => {
          near(`V(out) ${labels[k]} at ${t * 1e3} ms`, col(`V(out) ${labels[k]}`)[i], at(t, (j) => ref.y[j]));
          near(`V(out) - probe ${labels[k]} at ${t * 1e3} ms`, col(`${diff?.label} ${labels[k]}`)[i], at(t, (j) => ref.y[j] - probe(ref.x[j])));
        });
      });
    }
    expect(`${name}: the CSV has each trace's own values at each X, and a formula of both is on the runs (BL752)`, bad, `${rows.length - 1} rows, ${head.length} columns, largest difference ${worst.toExponential(1)}`);
  } catch (e) {
    expect(`${name}: the CSV and the formula (BL752)`, [String(e?.message ?? e).split('\n')[0]]);
  } finally {
    await closeArea(`sweep-beside-${familyFirst ? 1 : 2}`, context, page);
  }
}

export async function runSweep(browser, base) {
  await flow(browser, base, 'en');
  await formulaErrors(browser, base, 'en');
  await sweepAreas(browser, base);
  await measuredRun(browser, base, 'en');
  await shownRuns(browser, base);
}
export async function runSweepNb(browser, base) {
  await flow(browser, base, 'nb');
  await formulaErrors(browser, base, 'nb');
  await measuredRun(browser, base, 'nb');
}
