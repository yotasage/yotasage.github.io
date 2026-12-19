// Step V2b of docs/inl-dnl/milestones-2.md (D30, D34): the pair's differential sweep on the Sweep tab, called by area
// overview of npm run ui. On the owner's A0.CSV and B0.CSV (read by exact path; the example when absent): accepting
// the pair switches the stage to the Sweep tab once; A − B is the one lane, P, N and the common mode listed and hidden;
// the drawn A − B at a zoom that draws points equals the core's pair:diff (the core compiled here and run in Node on
// the same files); its run bands and visits are P's; a range dragged on A − B gives the same selection as on A; a
// stretch left out on A − B leaves out both logs; the tip; the common mode; unpaired, the Sweep tab as before.
// V6a: the pair's traces are shown and hidden in the Traces tab (the strip) and the legend, one state: no row of its own.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTraces } from './ui-insp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** lib/inl's core compiled with the repo's TypeScript into .build-sweep (once). */
let compiled = null;
function inlCore() {
  if (compiled) return compiled;
  const build = join(ROOT, 'scripts', 'harness', 'inl', '.build-sweep');
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  const cfg = join(build, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({
    compilerOptions: { lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true, resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: ROOT, typeRoots: [join(ROOT, 'node_modules', '@types')], types: ['node'] },
    files: ['worker/core.ts', 'pairSweep.ts'].map((f) => join(ROOT, 'lib', 'inl', f)),
  }));
  const tsc = join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  const c = spawnSync(tsc, ['-p', cfg], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (c.status !== 0) throw new Error('lib/inl did not compile');
  writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
  const req = createRequire(import.meta.url);
  compiled = { core: req(join(build, 'lib', 'inl', 'worker', 'core.js')), sweep: req(join(build, 'lib', 'inl', 'pairSweep.js')) };
  return compiled;
}

const used = (page) =>
  page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=inl-ov-used]')].map((u) => [u.dataset.name, { kept: +u.dataset.kept, excluded: +u.dataset.excluded, range: +u.dataset.range }])));

/** Waits until the overview's lanes are `traces` (comma list of diff, p, n, cm, log) with bands; its dataset or null. */
async function waitTraces(page, traces, ms = 30000) {
  try {
    const h = await page.waitForFunction((want) => {
      const o = document.querySelector('[data-testid=inl-overview]');
      if (!o || o.dataset.traces !== want || !window.__inlOverview) return null;
      if ((o.dataset.bands ?? '').split(',').some((b) => !(+b > 0)) || (o.dataset.kind ?? '').split(',').some((k) => !k)) return null;
      return { ...o.dataset };
    }, traces, { timeout: ms, polling: 100 });
    return await h.jsonValue();
  } catch {
    return null;
  }
}

const PAIR_IDS = ['diff', 'p', 'n', 'cm'];
/** V6a, W5b: the Traces tab's eyes of the pair's traces (`id:1` shown, `id:0` hidden), the tab opened by the toolbar's button. */
async function pairBoxes(page) {
  await openTraces(page);
  return page.evaluate((ids) => ids.map((k) => document.querySelector(`[data-testid=inl-traces-list] [data-testid="inl-trace-${k}"]`)).map((c, i) => (c ? `${ids[i]}:${c.getAttribute('aria-pressed') === 'true' ? 1 : 0}` : '')).filter(Boolean).join(','), PAIR_IDS);
}
/** V6a, W5b: a pair's trace shown or hidden from the Traces tab. */
async function toggleTrace(page, k) {
  await openTraces(page);
  await page.click(`[data-testid=inl-traces-list] [data-testid="inl-trace-${k}"]`);
}
/** V6a: the Sweep legend's rows as `id:hidden` for the pair's traces. */
const legendPair = (page) =>
  page.evaluate((ids) => {
    const L = JSON.parse(document.querySelector('[data-testid=inl-overview] [data-legend]')?.dataset.legend || 'null');
    return L ? L.rows.filter((r) => ids.includes(r.id)).map((r) => `${r.id}:${r.hidden ? 0 : 1}`).join(',') : '';
  }, PAIR_IDS);

/** Waits until the readings used differ from `prev` (an edit has been analysed). */
async function changed(page, prev, ms = 20000) {
  const before = JSON.stringify(prev);
  await page.waitForFunction((b) => JSON.stringify(Object.fromEntries([...document.querySelectorAll('[data-testid=inl-ov-used]')].map((u) => [u.dataset.name, { kept: +u.dataset.kept, excluded: +u.dataset.excluded, range: +u.dataset.range }]))) !== b, before, { timeout: ms, polling: 50 }).catch(() => {});
}

/** Lane `k`'s middle and the plot's x at share `a`, in page pixels. */
async function laneAt(page, k, a) {
  const box = await page.locator('[data-testid=inl-overview-canvas]').boundingBox();
  const L = await page.evaluate(() => window.__inlOverview.layout);
  const lane = L.lanes[k];
  return { x: box.x + L.plotX + a * L.plotW, y: box.y + lane.y + lane.h / 2 };
}

async function drag(page, k, a, b, shift = false) {
  const p0 = await laneAt(page, k, a);
  const p1 = await laneAt(page, k, b);
  await page.mouse.move(p0.x, p0.y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.down();
  for (let s = 1; s <= 6; s++) await page.mouse.move(p0.x + ((p1.x - p0.x) * s) / 6, p0.y);
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}

export async function areaSweep(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, existsSync, readFileSync } = h;
  console.log('\n--- the pair\'s differential sweep (V2b)');
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const owner = existsSync(a0p) && existsSync(b0p);
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const page = o.page;
  if (owner) await dropFiles(page, [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }]);
  else {
    console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: the example instead, without the comparison with the core`);
    await page.click('[data-testid=inl-start-example]');
  }
  const label = owner ? 'owner' : 'example';
  await waitSummary(page, { logs: 2 });
  const before = await page.evaluate(() => document.querySelector('[data-testid=inl-overview]')?.dataset.traces ?? '');
  await page.click('[data-testid=inl-pair-accept]');
  await waitSummary(page, { logs: 2, pair: true });
  const tab = await page.evaluate(() => ({ sweep: document.querySelector('[data-testid=inl-chart-tab-sweep]')?.getAttribute('aria-selected'), off: document.querySelector('[data-testid=inl-sweep]')?.hasAttribute('data-off') }));
  ok(tab.sweep === 'true' && tab.off === false, `${label}: accepting the pair shows the Sweep tab (D30)`, JSON.stringify(tab));
  const d0 = await waitTraces(page, 'diff');
  const listed = await pairBoxes(page);
  const inLegend = await legendPair(page);
  const row = await page.locator('[data-testid=inl-ov-traces]').count();
  ok(d0 !== null && listed === 'diff:1,p:0,n:0,cm:0' && inLegend === listed && row === 0,
    `${label}: A − B is the one lane; P, N and the common mode listed hidden in the Traces tab and the legend alike, with no row of their own`, `${d0 ? `bands ${d0.bands}, runs ${d0.runs}` : 'timed out'}; the Traces tab ${listed}; legend ${inLegend}; row ${row} (before accepting: ${before})`);
  if (!d0) return void (await o.context.close());
  const names = Object.keys(await used(page));
  const [pName] = names;

  // P's run bands and visits on A − B: the same as on P's own lane.
  await toggleTrace(page, 'p');
  await waitTraces(page, 'diff,p');
  const same = await page.evaluate(() => {
    const [d, p] = window.__inlOverview.lanes;
    const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    return { runs: eq(d.runs.map((r) => r.startMs), p.runs.map((r) => r.startMs)) && eq(d.runs.map((r) => r.endMs), p.runs.map((r) => r.endMs)), bands: eq([...d.bands.startMs], [...p.bands.startMs]) && eq([...d.bands.endMs], [...p.bands.endMs]), n: d.runs.length, v: d.bands.startMs.length, names: window.__inlOverview.ids.length };
  });
  ok(same.runs && same.bands && same.n > 0, `${label}: A − B's run bands and visits line up with ${pName}'s`, `${same.n} runs, ${same.v} visits`);

  // A range dragged on A − B gives the same selection as on A.
  const u0 = await used(page);
  await drag(page, 0, 0.3, 0.6);
  await changed(page, u0);
  const onDiff = { used: await used(page), from: await page.inputValue('[data-testid=inl-ov-from]'), to: await page.inputValue('[data-testid=inl-ov-to]') };
  await page.keyboard.press('Control+z');
  await changed(page, onDiff.used);
  await drag(page, 1, 0.3, 0.6);
  await changed(page, u0);
  const onP = { used: await used(page), from: await page.inputValue('[data-testid=inl-ov-from]'), to: await page.inputValue('[data-testid=inl-ov-to]') };
  ok(JSON.stringify(onDiff) === JSON.stringify(onP) && names.every((n) => onP.used[n].range > 0), `${label}: a range dragged on A − B gives the same selection as on ${pName}`, `${onDiff.from} – ${onDiff.to}; ${names.map((n) => `${n} ${onDiff.used[n].kept}/${onP.used[n].kept}`).join(', ')}`);
  await page.keyboard.press('Control+z');
  await changed(page, onP.used);

  // A stretch left out on A − B leaves out both logs.
  const u1 = await used(page);
  await drag(page, 0, 0.45, 0.5, true);
  await changed(page, u1);
  const u2 = await used(page);
  ok(names.every((n) => u2[n].excluded > 0 && u2[n].kept < u1[n].kept), `${label}: Shift+drag on A − B leaves the stretch out of both logs`, names.map((n) => `${n} ${u2[n].excluded} left out`).join(', '));
  await page.keyboard.press('Control+z');
  await changed(page, u2);
  await toggleTrace(page, 'p');
  await waitTraces(page, 'diff');

  // The tip on A − B: its name, the time, the value, P's visit and code.
  const tp = await laneAt(page, 0, 0.62);
  await page.mouse.move(tp.x, tp.y);
  const tip = (await page.locator('[data-testid=inl-overview-tip]').textContent().catch(() => '')) ?? '';
  ok(/ − /.test(tip) && /\d\d:\d\d:\d\d/.test(tip) && /code|between|not paired/.test(tip), `${label}: the tip on A − B`, tip.replace(/\n/g, ' | '));
  // K9 (BL424): in a paired visit the tip gives the visit's difference with its SE and its code, not P's level.
  let pairedTip = '';
  for (const a of [0.62, 0.3, 0.45, 0.75, 0.15, 0.9]) {
    const q = await laneAt(page, 0, a);
    await page.mouse.move(q.x, q.y);
    pairedTip = (await page.locator('[data-testid=inl-overview-tip]').textContent().catch(() => '')) ?? '';
    if (/difference/.test(pairedTip)) break;
  }
  ok(/visit \d+ · code \d+ · difference \S+ \S*V \(SE \S+ \S*V\)/.test(pairedTip), `${label}: K9 the tip on A − B in a paired visit gives the code, the difference and its SE`, pairedTip.replace(/\n/g, ' | '));

  // Zoomed until the lane draws its readings: the drawn A − B against the core's pair:diff.
  for (let k = 0; k < 30; k++) {
    const kind = await page.evaluate(() => window.__inlOverview.lanes[0].sources[0]?.kind);
    const v = await page.evaluate(() => { const o = document.querySelector('[data-testid=inl-overview]').dataset; return { from: +o.from, to: +o.to }; });
    const src = await page.evaluate(() => { const s = window.__inlOverview.lanes[0].sources[0]; return s ? { from: s.fromMs, to: s.toMs } : null; });
    if (kind === 'points' && src && src.from <= v.from && src.to >= v.to) break;
    const p = await laneAt(page, 0, 0.62);
    await page.mouse.move(p.x, p.y);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -700);
    await page.keyboard.up('Control');
    await page.evaluate(() => new Promise((r) => setTimeout(r, 120)));
  }
  const drawn = await page.evaluate(() => {
    const s = window.__inlOverview.lanes[0].sources[0];
    return { id: window.__inlOverview.ids[0], kind: s.kind, t: [...s.t], v: [...s.v].map((x) => (x === x ? x : null)) };
  });
  if (flags.shots) await page.screenshot({ path: join(OUT, 'ui-sweep-zoom.png') });
  if (owner) {
    const { core: C, sweep: S } = inlCore();
    const core = new C.InlCore({ budgetMs: 1000 });
    const logs = (await core.open([{ name: 'A0.CSV', data: new Uint8Array(readFileSync(a0p)), lastModified: 1 }, { name: 'B0.CSV', data: new Uint8Array(readFileSync(b0p)), lastModified: 1 }])).logs;
    const [a, b] = logs.map((l) => l.id);
    await core.analyse({ v: 1, pairs: [{ p: a, n: b }] });
    const view = core.ov.laneView(S.pairLaneId('diff', a, b));
    let agree = 0;
    let finite = 0;
    const bad = [];
    for (let i = 0; i < drawn.t.length; i++) {
      let lo = 0;
      let hi = view.n;
      while (lo < hi) {
        const m = (lo + hi) >>> 1;
        if (view.tMs[m] < drawn.t[i]) lo = m + 1;
        else hi = m;
      }
      const want = view.values[lo];
      const got = drawn.v[i];
      const eq = view.tMs[lo] === drawn.t[i] && (got === null ? !(want === want) : got === want);
      if (eq) agree++;
      else if (bad.length < 3) bad.push(`${drawn.t[i]}: ${got} vs ${want}`);
      if (got !== null) finite++;
    }
    ok(drawn.kind === 'points' && drawn.id === S.pairLaneId('diff', a, b) && drawn.t.length > 10 && agree === drawn.t.length && finite > 0, `${label}: the drawn A − B equals the core's pair:diff reading for reading`, `${agree} of ${drawn.t.length} readings (${finite} finite) at ${drawn.kind}${bad.length ? `; ${bad.join('; ')}` : ''}`);
  } else ok(drawn.kind === 'points' && drawn.t.length > 10, `${label}: A − B drawn reading by reading when zoomed`, `${drawn.t.length} readings`);
  await page.click('[data-testid=inl-fit]');

  // The common mode, then every trace; with every one hidden, A − B keeps its (empty) lane.
  await toggleTrace(page, 'cm');
  const cm = await waitTraces(page, 'diff,cm');
  const cmRange = await page.evaluate(() => { const l = window.__inlOverview.lanes[1]; return [l.lo, l.hi]; });
  ok(cm !== null && cmRange.every((x) => x === x), `${label}: the common mode as a lane of its own`, `${cmRange.map((x) => x.toFixed(4)).join(' … ')} V`);
  for (const k of ['p', 'n']) await toggleTrace(page, k);
  ok((await waitTraces(page, 'diff,p,n,cm')) !== null, `${label}: A − B, P, N and the common mode shown together`);
  // One state: a click on N's name in the legend hides its lane, and the Traces tab agrees; undo brings it back.
  const nRow = await page.evaluate(() => JSON.parse(document.querySelector('[data-testid=inl-overview] [data-legend]').dataset.legend).rows.find((r) => r.id === 'n'));
  const nBox = await page.locator('[data-testid=inl-overview] [data-legend]').boundingBox();
  await page.mouse.click(nBox.x + nRow.name.x + 6, nBox.y + nRow.name.y + nRow.name.h / 2);
  const noN = await waitTraces(page, 'diff,p,cm');
  const boxesNoN = await pairBoxes(page);
  await page.keyboard.press('Control+z');
  const backN = await waitTraces(page, 'diff,p,n,cm');
  ok(noN !== null && boxesNoN === 'diff:1,p:1,n:0,cm:1' && backN !== null, `${label}: N hidden from the legend leaves its lane and is unticked in the Traces tab; undo shows it again`, boxesNoN);
  if (flags.shots) await page.screenshot({ path: join(OUT, 'ui-sweep-owner.png'), clip: { x: 0, y: 0, width: 1000, height: 900 } });
  for (const k of ['p', 'n', 'cm', 'diff']) await toggleTrace(page, k);
  const none = await waitTraces(page, 'diff');
  const noneBoxes = await pairBoxes(page);
  ok(none !== null && noneBoxes === 'diff:0,p:0,n:0,cm:0' && (await legendPair(page)) === noneBoxes, `${label}: every trace hidden: A − B keeps its lane, empty, and each is listed hidden`, noneBoxes);
  await toggleTrace(page, 'diff');

  // Unpaired: the Sweep tab as before, a lane per log (W5b: the pair block is in the Data tab, the Traces tab was open).
  await page.click('[data-testid=inl-left-tab-data]');
  await page.click('[data-testid=inl-pair-unpair]');
  const unpaired = (await waitTraces(page, 'log,log')) !== null ? await pairBoxes(page) : null;
  ok(unpaired === '', `${label}: without a pair, a lane per log and none of the pair's traces in the Traces tab`, String(unpaired));
  ok(o.rec.errors.length === 0, `${label}: no page error`, o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}
