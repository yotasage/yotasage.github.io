// Step L5: the analysis core (lib/inl/worker) on the owner's A0/B0 (when found), synth 1M (its HMC files read through
// the core) and synth 10M (added as a part: the fixture has no text), run in this thread: per stage the results
// computed and kept, the time, the steps, the longest step, then the slices and the longest slice, the reruns after a
// late change (B-SETTING) and a detection change (B-REDETECT). Then the core in a worker_threads worker (core-worker.mjs)
// with the page's client (client.js) on this thread, whose event-loop delay is measured with
// perf_hooks.monitorEventLoopDelay while the worker reads and analyses: B-TASK (≤ 50 ms), B-1M (≤ 2 s from the files),
// B-10M (≤ 20 s) and cancel at 10M (≤ 200 ms). Called by check.mjs with the compiled modules.
// K4: with `--text10m` (BL249) the 10M fixture is also written as HMC8012 text (4 files, about 250 MB) and read through
// the core in this thread (the page's fallback, local.ts) and in the worker, files to result against B-10M.
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Worker } from 'node:worker_threads';

const STAGES = ['read', 'group', 'select', 'steps', 'visits', 'levels', 'pairs', 'linearity'];
const f1 = (v) => v.toFixed(1);

function stageTable(label, stats) {
  console.log(`  ${label}: ${f1(stats.ms)} ms in ${stats.slices} slice(s), longest slice ${f1(stats.longestSliceMs)} ms`);
  const head = ['stage', 'runs', 'kept', 'ms', 'steps', 'longest step ms'];
  const rows = STAGES.map((s) => [s, stats.stages[s]]).filter(([, x]) => x.runs || x.hits || x.steps).map(([s, x]) => [s, String(x.runs), String(x.hits), f1(x.ms), String(x.steps), f1(x.longestStepMs)]);
  const cells = [head, ...rows];
  const w = head.map((_, k) => Math.max(...cells.map((r) => r[k].length)));
  for (const r of cells) console.log(`    ${r.map((v, k) => (k ? v.padStart(w[k]) : v.padEnd(w[k]))).join('  ')}`);
}
const reruns = (stats) => STAGES.filter((s) => stats.stages[s].runs).map((s) => `${s} ${stats.stages[s].runs}`).join(', ') || 'none';

export async function checkCore({ build, ok, owner: ownerSet }) {
  const require = createRequire(import.meta.url);
  const { InlCore } = require(join(build, 'lib', 'inl', 'worker', 'core.js'));
  const { InlClient } = require(join(build, 'lib', 'inl', 'worker', 'client.js'));
  const S = require(join(build, 'lib', 'inl', 'synth.js'));
  const enc = new TextEncoder();
  const longest = [];

  // ── The owner's logs ──
  // The files of --a and --b (owner-files.mjs; default A0.CSV and B0.CSV), by exact path.
  const owner = ownerSet.all;
  console.log(`\ncore (L5) on the owner's ${owner.map((f) => f.name).join(' + ')}, in this thread`);
  if (ownerSet.missing.length) console.log('  not found on this machine: skipped');
  else {
    const core = new InlCore();
    const files = owner.map((f) => ({ name: f.name, data: new Uint8Array(readFileSync(f.path)), lastModified: statSync(f.path).mtimeMs }));
    const opened = await core.open(files);
    stageTable('open', opened.stats);
    const [a, b] = ['A', 'B'].map((n) => opened.logs.find((l) => l.name === n)?.id);
    ok(a && b, 'owner: logs A and B');
    const settings = { v: 1, pairs: [{ p: a, n: b }] };
    const r = await core.analyse(settings);
    stageTable('analyse', r.stats);
    const total = opened.stats.ms + r.stats.ms;
    console.log(`  B-OWNER: both files to the first full result ${f1(total)} ms (budget 1500 ms, engine only)`);
    ok(total <= 1500, `owner: ${f1(total)} ms over B-OWNER`);
    const levels = r.logs.map((l) => l.levels.value.levels.length);
    const pl = r.pairs[0].linearity.value.linearity;
    const T = pl.p.table.terminal;
    console.log(`  levels ${levels.join(' and ')}; pair suggested ${r.pairs[0].pair.value.suggestion.suggested}; A's LSB ${(T.lsb * 1e3).toFixed(4)} mV, max |DNL| ${T.maxDnl.value.toFixed(3)} LSB, max |INL| ${T.maxInl.value.toFixed(3)} LSB; differential LSB ${(pl.matched.table.terminal.lsb * 1e3).toFixed(4)} mV`);
    ok(levels.every((n) => n === 64), `owner: ${levels.join(', ')} levels, expected 64`);
    ok(Math.abs(T.lsb * 1e3 - 96.1762) < 5e-4 && Math.abs(T.maxDnl.value + 0.207) < 5e-4, 'owner: A\'s LSB and max |DNL| differ from test-files.md');
    const late = await core.analyse({ ...settings, linearity: { line: 'best' } });
    console.log(`  B-SETTING (line → best): ${f1(late.stats.ms)} ms, reruns: ${reruns(late.stats)}`);
    ok(late.stats.stages.steps.runs + late.stats.stages.levels.runs + late.stats.stages.pairs.runs === 0 && late.stats.stages.linearity.runs === 3, `owner: a late change reran ${reruns(late.stats)}`);
    ok(late.stats.ms <= 100, `owner: B-SETTING ${f1(late.stats.ms)} ms`);
    const det = await core.analyse({ ...settings, linearity: { line: 'best' }, defaults: { steps: { k: 9 } } });
    console.log(`  B-REDETECT (k → 9): ${f1(det.stats.ms)} ms, reruns: ${reruns(det.stats)}`);
    ok(det.stats.stages.select.runs === 0 && det.stats.stages.steps.runs === 2, `owner: a detection change reran ${reruns(det.stats)}`);
    ok(det.stats.ms <= 300, `owner: B-REDETECT ${f1(det.stats.ms)} ms`);
    longest.push(['owner', r.stats.longestSliceMs]);
  }

  // ── Synth 1M and 10M in this thread ──
  console.log('\ncore (L5) on synth 1M (its files read by the core) and 10M (added as a part), in this thread');
  {
    const t = performance.now();
    const log = S.synthLog(S.fixtureSpec('1M'));
    const files = log.files.map((f) => ({ name: f.name, data: enc.encode(f.text), lastModified: 1 }));
    console.log(`  synth-1M: ${log.truth.n} readings in ${files.length} file(s), ${(files.reduce((x, f) => x + f.data.byteLength, 0) / 1e6).toFixed(1)} MB (made in ${f1((performance.now() - t) / 1000)} s)`);
    const core = new InlCore();
    const opened = await core.open(files);
    stageTable('open', opened.stats);
    const r = await core.analyse({ v: 1 });
    stageTable('analyse', r.stats);
    console.log(`  levels ${r.logs[0].levels.value.levels.length}; B-1M (files to result): ${f1(opened.stats.ms + r.stats.ms)} ms`);
    ok(r.logs[0].levels.value.levels.length === 256, 'synth-1M: 256 levels');
    const late = await core.analyse({ v: 1, linearity: { combine: 'normalised' } });
    console.log(`  late change (combine → normalised): ${f1(late.stats.ms)} ms, reruns: ${reruns(late.stats)}`);
    ok(late.stats.stages.steps.runs === 0 && late.stats.stages.linearity.runs === 1, `synth-1M: a late change reran ${reruns(late.stats)}`);
    longest.push(['1M', opened.stats.longestSliceMs, r.stats.longestSliceMs]);
  }
  {
    const t = performance.now();
    const { truth } = S.synthLog(S.fixtureSpec('10M'));
    const core = new InlCore();
    core.addParts([S.synthPart(truth)]);
    console.log(`  synth-10M: ${truth.n} readings (made in ${f1((performance.now() - t) / 1000)} s)`);
    let reports = 0;
    const r = await core.analyse({ v: 1 }, { onProgress: () => reports++ });
    stageTable('analyse', r.stats);
    console.log(`  levels ${r.logs[0].levels.value.levels.length}; ${reports} progress reports; B-10M (from the part): ${f1(r.stats.ms)} ms`);
    ok(r.logs[0].levels.value.levels.length === 4096, 'synth-10M: 4096 levels');
    const late = await core.analyse({ v: 1, linearity: { line: 'best' } });
    console.log(`  late change (line → best): ${f1(late.stats.ms)} ms, reruns: ${reruns(late.stats)}`);
    ok(late.stats.stages.steps.runs === 0 && late.stats.stages.linearity.runs === 1, `synth-10M: a late change reran ${reruns(late.stats)}`);
    longest.push(['10M', r.stats.longestSliceMs]);
  }
  for (const [name, ...ms] of longest) {
    const worst = Math.max(...ms);
    console.log(`  longest slice ${name}: ${f1(worst)} ms${worst > 10 ? ' (over the 10 ms target: a one-call stage, notes-L5.md)' : ''}`);
  }

  // ── In a worker, with the page's client on this thread ──
  console.log('\ncore (L5) in a worker_threads worker (core-worker.mjs serves the compiled serve.js; inl.worker.ts needs a browser\'s self), client on this thread');
  const inWorker = async (fixture, run) => {
    const w = new Worker(new URL('./core-worker.mjs', import.meta.url), { workerData: { build, fixture } });
    let toClient = null;
    let parts = null;
    const partsReady = new Promise((resolve) => (parts = resolve));
    w.on('message', (d) => (d && d.harness === 'parts' ? parts(d.logs) : toClient?.(d)));
    const client = new InlClient({ kind: 'worker', post: (m, t) => w.postMessage(m, t), listen: (fn) => (toClient = fn), dispose: () => w.terminate() });
    try {
      await client.ready;
      return await run(client, fixture ? await partsReady : null);
    } finally {
      await w.terminate();
    }
  };
  const measured = async (fn) => {
    const h = monitorEventLoopDelay({ resolution: 1 });
    h.enable();
    const t = performance.now();
    const v = await fn();
    const ms = performance.now() - t;
    h.disable();
    return { v, ms, maxDelay: h.max / 1e6 };
  };
  await inWorker(null, async (client) => {
    const log = S.synthLog(S.fixtureSpec('1M'));
    const files = log.files.map((f) => ({ name: f.name, data: enc.encode(f.text), lastModified: 1 }));
    let reports = 0;
    let firstAt = null;
    const t0 = performance.now();
    const onProgress = () => {
      reports++;
      firstAt ??= performance.now() - t0;
    };
    const m = await measured(async () => {
      await client.open(files, { onProgress }).result;
      return client.analyse({ v: 1 }, { onProgress }).result;
    });
    console.log(`  synth-1M: files to result ${f1(m.ms)} ms (B-1M ≤ 2000), first progress after ${f1(firstAt ?? NaN)} ms, ${reports} reports; max event-loop delay here ${f1(m.maxDelay)} ms (B-TASK ≤ 50); bytes transferred: ${files[0].data.byteLength === 0}`);
    ok(m.v.logs[0].levels.value.levels.length === 256, 'worker synth-1M: 256 levels');
    ok(m.ms <= 2000, `worker synth-1M: ${f1(m.ms)} ms over B-1M`);
    ok(m.maxDelay <= 50, `worker synth-1M: event-loop delay ${f1(m.maxDelay)} ms over B-TASK`);
    ok(files[0].data.byteLength === 0, 'worker synth-1M: the bytes were not transferred');
  });
  await inWorker('10M', async (client, logs) => {
    let reports = 0;
    let last = 0;
    const m = await measured(() => client.analyse({ v: 1 }, { onProgress: (p) => {
      reports++;
      last = p.share;
    } }).result);
    console.log(`  synth-10M (${logs[0].n} readings): analysed in ${f1(m.ms)} ms (B-10M ≤ 20000), ${reports} progress reports up to ${(100 * last).toFixed(0)} %; max event-loop delay here ${f1(m.maxDelay)} ms (B-TASK ≤ 50); worker's longest slice ${f1(m.v.stats.longestSliceMs)} ms`);
    stageTable('worker analyse', m.v.stats);
    ok(m.v.logs[0].levels.value.levels.length === 4096, 'worker synth-10M: 4096 levels');
    ok(m.ms <= 20000, `worker synth-10M: ${f1(m.ms)} ms over B-10M`);
    ok(m.maxDelay <= 50, `worker synth-10M: event-loop delay ${f1(m.maxDelay)} ms over B-TASK`);
    ok(reports >= 20, `worker synth-10M: only ${reports} progress reports`);
    // Cancel within 200 ms: a detection change reruns the steps, cancelled a second in.
    let sent = 0;
    const job = client.analyse({ v: 1, defaults: { steps: { k: 9 } } });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    sent = performance.now();
    job.cancel();
    const how = await job.result.then(() => 'finished', (e) => e.name);
    const took = performance.now() - sent;
    console.log(`  cancel at 10M: ${how} ${f1(took)} ms after the cancel (≤ 200 ms)`);
    ok(how === 'InlCancelledError' && took <= 200, `worker synth-10M: cancel ${how} after ${f1(took)} ms`);
  });

  // ── BL249: the 10M fixture as text, read through the core ──
  if (process.argv.includes('--text10m')) {
    const text10m = () => {
      const t = performance.now();
      const log = S.synthLog({ ...S.fixtureSpec('10M'), noText: false, files: 4 });
      const files = log.files.map((f) => ({ name: f.name, data: enc.encode(f.text), lastModified: 1 }));
      const mb = files.reduce((x, f) => x + f.data.byteLength, 0) / 1e6;
      return { files, mb, n: log.truth.n, madeS: (performance.now() - t) / 1000 };
    };
    console.log('\nBL249: synth 10M as HMC8012 text, read through the core');
    {
      const { files, mb, n, madeS } = text10m();
      console.log(`  synth-10M text: ${n} readings in ${files.length} files, ${f1(mb)} MB (made in ${f1(madeS)} s)`);
      const core = new InlCore();
      let reports = 0;
      const opened = await core.open(files, { onProgress: () => reports++ });
      stageTable('open in this thread (the page\'s fallback)', opened.stats);
      console.log(`  read ${f1(opened.stats.ms / 1000)} s (${f1(mb / (opened.stats.ms / 1000))} MB/s), ${reports} progress reports, ${opened.logs[0]?.n} readings`);
      ok(opened.logs.length === 1 && opened.logs[0].n > 9e6, `text 10M: ${opened.logs.length} log(s), ${opened.logs[0]?.n} readings`);
    }
    await inWorker(null, async (client) => {
      const { files, mb } = text10m();
      let reports = 0;
      const m = await measured(async () => {
        const logs = await client.open(files, { onProgress: () => reports++ }).result;
        const read = performance.now();
        const v = await client.analyse({ v: 1 }, { onProgress: () => reports++ }).result;
        return { logs, v, read };
      });
      const r = m.v.v;
      console.log(`  worker: ${f1(mb)} MB files to result ${f1(m.ms / 1000)} s (B-10M ≤ 20 s from the part; read ${f1(m.v.logs.stats.ms / 1000)} s, analyse ${f1(r.stats.ms / 1000)} s), ${reports} progress reports; max event-loop delay here ${f1(m.maxDelay)} ms (B-TASK ≤ 50); worker's longest slice: read ${f1(m.v.logs.stats.longestSliceMs)} ms, analyse ${f1(r.stats.longestSliceMs)} ms`);
      ok(r.logs[0].levels.value.levels.length === 4096, 'worker text 10M: 4096 levels');
      ok(m.maxDelay <= 50, `worker text 10M: event-loop delay ${f1(m.maxDelay)} ms over B-TASK`);
    });
  }
}
