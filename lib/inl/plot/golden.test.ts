// Step V3a of docs/inl-dnl/milestones-2.md: every chart kind on the frame gives R1's display list with the default
// view and style (SHA-256 of goldenCases.ts' canonical text against golden-charts.json), and on every case a hidden
// trace removes exactly its items and a colour changes exactly those items.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { DisplayItem, DisplayList } from '../../plotter/scene/list';
import { DEFAULT_VIEW, EMPTY_STYLE } from './frame';
import hashes from './golden-charts.json';
import { canonicalItems, canonicalText, goldenCases } from './goldenCases';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

test('golden: every case\'s default list is R1\'s (hashes of golden-charts.json), also with the default view and an empty style', () => {
  const known = hashes as Record<string, string>;
  const cases = goldenCases();
  assert.deepEqual(cases.map((k) => k.name).sort(), Object.keys(known).sort(), 'the cases and the hash file list the same names');
  const differ: string[] = [];
  for (const k of cases) {
    const text = canonicalText(k.build().list);
    if (sha(text) !== known[k.name]) {
      differ.push(k.name);
      // Only the hashes are kept, so a runner elsewhere (CI) prints the list to compare with the workstation's.
      console.log(`--- golden ${k.name} ${sha(text)} (Node ${process.versions.node}, V8 ${process.versions.v8})\n${text}\n--- end ${k.name}`);
    }
    assert.equal(canonicalText(k.build({ view: DEFAULT_VIEW, style: EMPTY_STYLE }).list), text, `${k.name}: explicit defaults`);
  }
  assert.deepEqual(differ, [], 'these lists differ from R1\'s (run scripts/harness/inl/golden-charts.mjs --against r1 for the first differing item)');
});

/** The items in drawing order as JSON, clips as their rect only (so a clip's count does not differ). */
function flat(list: DisplayList): string[] {
  const out: string[] = [];
  const walk = (items: readonly DisplayItem[]) => {
    for (const it of items) {
      if (it.k === 'clip') {
        out.push(JSON.stringify(['clip', it.x, it.y, it.w, it.h]));
        walk(it.items);
      } else out.push(canonicalItems({ width: 0, height: 0, items: [it] })[1].json);
    }
  };
  walk(list.items);
  return out;
}

const NEW = '#123456';

function coloursOf(json: string): string[] {
  const o = JSON.parse(json) as Record<string, unknown>;
  const out: string[] = [];
  if (typeof o.fill === 'string') out.push(o.fill);
  if (typeof o.color === 'string') out.push(o.color);
  if (o.stroke && typeof (o.stroke as { color?: unknown }).color === 'string') out.push((o.stroke as { color: string }).color);
  return out;
}

/** The name of a row of the Runs map. */
const mapName = (name: string, item: string): boolean => {
  const o = JSON.parse(item) as { k: string; align?: string; baseline?: string; text?: string };
  return name.startsWith('compare-runs') && o.k === 'text' && o.align === 'right' && o.baseline === 'middle' && /^Run \d+$/.test(o.text ?? '');
};

test('golden: on every case a hidden trace removes exactly its items and a colour changes exactly those items', () => {
  let traces = 0;
  let drawn = 0;
  for (const k of goldenCases()) {
    const base = k.build();
    const ids = (base.traces ?? []).map((t) => t.id);
    assert.ok(ids.length >= 1, `${k.name}: traces`);
    assert.equal(new Set(ids).size, ids.length, `${k.name}: unique trace ids ${ids.join()}`);
    assert.ok((base.panels ?? []).length >= 1, `${k.name}: panels`);
    const def = flat(base.list);
    for (const id of ids) {
      traces++;
      const hid = flat(k.build({ style: { traces: { [id]: { hidden: true } } } }).list);
      const col = flat(k.build({ style: { traces: { [id]: { colour: NEW } } } }).list);
      assert.equal(col.length, def.length, `${k.name} ${id}: a colour keeps every item`);
      const changed: number[] = [];
      // K27c (BL708): the Runs map names its rows in the runs' colours; hiding a run's line keeps its row, its name muted.
      for (let i = 0; i < def.length; i++) if (col[i] !== def[i] && !mapName(k.name, col[i])) changed.push(i);
      for (const i of changed) {
        const cs = coloursOf(col[i]);
        assert.ok(cs.length && cs.every((c) => c === NEW), `${k.name} ${id}: item ${i} in the new colour: ${col[i].slice(0, 160)}`);
        // Only the colour differs.
        const strip = (s: string) => s.split(NEW).join('C');
        const o = coloursOf(def[i]);
        let d = def[i];
        for (const c of o) d = d.split(`"${c}"`).join('"C"');
        assert.equal(strip(col[i]), d, `${k.name} ${id}: item ${i} changes only its colour`);
      }
      // The hidden list is the default list without exactly the recoloured items, in order.
      const keep = def.filter((_, i) => !changed.includes(i));
      const plain = (list: string[]) => list.map((s) => (mapName(k.name, s) ? s.replace(/"color":"[^"]*"/, '"color":""') : s));
      assert.deepEqual(plain(hid), plain(keep), `${k.name} ${id}: hiding removes exactly the ${changed.length} recoloured item(s)`);
      if (changed.length) drawn++;
    }
  }
  assert.ok(traces >= 60 && drawn >= 50, `${traces} traces, ${drawn} with items`);
});
