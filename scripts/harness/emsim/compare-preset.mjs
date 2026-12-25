// BL142: the built-in via-pair preset (`presetVia('pair')`, its feeds along −x on L1 and +x on L6 since then) in a
// full-wave run against the stored openEMS fixture `via-c45` (docs/em-sim/notes-BL142.md). Our FDTD runs on WebGPU in
// headless Edge as compare-openems.mjs runs it (webgpu/compare-gpu.mts, tr_min 30 ps), is brought to the fixture's
// planes by compare-lib.mjs and held to the limits compare-openems.mjs froze for that fixture, beside the row
// compare.json stores for it. The preset as it was before (feeds along ±y, over return vias 3 and 6) is run too, for
// the reflection at its own ports. openEMS is not run; compare.json is not written.
//   npx tsx compare-preset.mjs [--json]      exit code 1 when a limit does not hold
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withWebGpuPage } from './webgpu/runner.mjs';
import * as L from './compare-lib.mjs';
import { LIMITS, viaRow } from './compare-openems.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TR_MIN = 30e-12;
const S = L.setups();
const preset = L.V.presetVia('pair', S.st);
const before = { ...preset, feeds: [{ ...preset.feeds[0], angle: 270 }, { ...preset.feeds[1], angle: 90 }] };
const cases = [['preset', preset], ['before', before]];

const runs = {};
await withWebGpuPage(path.join(HERE, 'webgpu', 'compare-gpu.mts'), async (page) => {
  const inf = await page.evaluate(() => cmp.info());
  if (!inf.ok) throw new Error(`no WebGPU: ${inf.reason}`);
  for (const [id, via] of cases) {
    const r = await page.evaluate((o) => cmp.run(o), { setup: { ...S.su, via }, kind: 'via', model: { trMin: TR_MIN } });
    console.error(`${id}: ${r.cells} cells, ${(r.ms / 1000).toFixed(1)} s, ${r.records.runs.map((q) => `${q.status}/${q.rows}`).join(' ')}; notes ${r.notes.join(', ') || 'none'}`);
    runs[id] = { ...r, records: L.unpackRecords(r.records) };
  }
}, { timeoutMs: 20 * 60_000, log: (s) => console.error(s) });

/** The run at its own ports, every port at 50 Ω: the largest and smallest |S| of the entries over 1–20 GHz. */
function own(run) {
  const f = Float64Array.from({ length: 191 }, (_, k) => 1e9 + 1e8 * k);
  const np = L.N.renormalize(L.Ru.nportOf(run.records, f), [50, 50, 50, 50]);
  const out = { s11: [Infinity, -Infinity], sdd11: [Infinity, -Infinity], sdd21: [Infinity, -Infinity] };
  for (let k = 0; k < f.length; k++) {
    const s = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => L.N.sEntry(np, k, i, j)));
    for (const [name, pick] of [['s11', L.pk.s11], ['sdd11', L.pk.sdd11], ['sdd21', L.pk.sdd21]]) {
      const a = L.cabs(pick(s));
      out[name][0] = Math.min(out[name][0], a); out[name][1] = Math.max(out[name][1], a);
    }
  }
  return out;
}

const row = viaRow('via-c45', { ...S, vias: { ...S.vias, 'via-c45': preset } }, runs.preset, null);
const stored = JSON.parse(readFileSync(L.OUT, 'utf8')).vias.find((v) => v.id === 'via-c45');
const held = [
  ['TDR |Δz| over 0–100 ps (Ω)', row.tdrDiff.fdtd, stored.tdrDiff.fdtd, LIMITS.tdr],
  ['|ΔSdd11| to 10 GHz', row.dS.fdtd.refl10, stored.dS.fdtd.refl10, LIMITS.s10],
  ['|ΔSdd21| to 10 GHz', row.dS.fdtd.trans10, stored.dS.fdtd.trans10, LIMITS.s10],
  ['|ΔSdd11| to 20 GHz', row.dS.fdtd.refl20, stored.dS.fdtd.refl20, LIMITS.s20],
  ['|ΔSdd21| to 20 GHz', row.dS.fdtd.trans20, stored.dS.fdtd.trans20, LIMITS.s20],
];
const o = {
  sameAsFixtureStructure: L.V.sameVia(preset, S.vias['via-c45']),
  cells: { preset: runs.preset.cells, before: runs.before.cells, stored: stored.cells },
  ports: { preset: runs.preset.ports.map((p) => `${p.name} ${p.axis}${p.dir > 0 ? '+' : '−'}`), before: runs.before.ports.map((p) => `${p.name} ${p.axis}${p.dir > 0 ? '+' : '−'}`) },
  held: held.map(([what, value, was, bar]) => ({ what, value, stored: was, limit: bar, ok: Number.isFinite(value) && value <= bar })),
  tdr: { openems: row.tdr.openems, preset: row.tdr.fdtd, stored: stored.tdr.fdtd },
  reflDb: { ghz: L.FREQS, openems: row.refl.openems, preset: row.refl.fdtd, stored: stored.refl.fdtd },
  transDb: { ghz: L.FREQS, openems: row.trans.openems, preset: row.trans.fdtd, stored: stored.trans.fdtd },
  sdc21Max: { preset: row.sdc21Max.fdtd, stored: stored.sdc21Max.fdtd },
  ownPorts1to20GHz: { preset: own(runs.preset), before: own(runs.before) },
};
if (process.argv.includes('--json')) console.log(JSON.stringify(o, (k, x) => (typeof x === 'number' ? Number(x.toPrecision(5)) : x), 1));
else {
  const n = (x, d = 4) => x.toFixed(d);
  console.log(`The preset is the structure compare.json's via-c45 row was run on: ${o.sameAsFixtureStructure}`);
  console.log(`cells ${o.cells.preset} (stored ${o.cells.stored}); the preset before: ${o.cells.before}`);
  console.log(`ports: ${o.ports.preset.join(', ')}; before: ${o.ports.before.join(', ')}`);
  for (const h of o.held) console.log(`${h.ok ? 'ok    ' : 'FAILED'} ${h.what}: ${n(h.value)} (stored ${n(h.stored)}, limit ${h.limit})`);
  console.log(`TDR window (Sdd, 100 Ω): openEMS ${n(o.tdr.openems.zMin, 2)}–${n(o.tdr.openems.zMax, 2)} Ω, the preset ${n(o.tdr.preset.zMin, 2)}–${n(o.tdr.preset.zMax, 2)} Ω (stored ${n(o.tdr.stored.zMin, 2)}–${n(o.tdr.stored.zMax, 2)})`);
  console.log(`|Sdd11| dB at ${L.FREQS.join(', ')} GHz: openEMS ${o.reflDb.openems.join(' ')}; the preset ${o.reflDb.preset.join(' ')}; stored ${o.reflDb.stored.join(' ')}`);
  console.log(`|Sdd21| dB at ${L.FREQS.join(', ')} GHz: openEMS ${o.transDb.openems.join(' ')}; the preset ${o.transDb.preset.join(' ')}; stored ${o.transDb.stored.join(' ')}`);
  console.log(`largest |Sdc21|: ${n(o.sdc21Max.preset)} (stored ${n(o.sdc21Max.stored)})`);
  for (const id of ['preset', 'before']) { const w = o.ownPorts1to20GHz[id]; console.log(`${id}, at its own ports over 1–20 GHz: |S11| ${n(w.s11[0], 3)}–${n(w.s11[1], 3)}, |Sdd11| ${n(w.sdd11[0], 3)}–${n(w.sdd11[1], 3)}, |Sdd21| ${n(w.sdd21[0], 3)}–${n(w.sdd21[1], 3)}`); }
}
process.exitCode = o.held.every((h) => h.ok) && o.sameAsFixtureStructure ? 0 : 1;
