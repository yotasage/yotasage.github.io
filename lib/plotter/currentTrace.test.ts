// F2 fix (docs/plotter/notes-F2.md): the one rule for the current trace, against a brute-force statement of the rule
// over every order, visibility and choice of four traces, and the cases the page meets (a fresh file, a hidden, removed
// or reordered trace, undo).
import assert from 'node:assert/strict';
import test from 'node:test';
import { currentTrace, currentTraceConfig, firstVisibleTrace } from './currentTrace';
import { pickModeTrace } from './layoutMap';

const cfg = (id: string, visible = true) => ({ id, visible });
const tr = (id: string, visible = true) => ({ config: cfg(id, visible) });

/** The rule in words: the chosen trace while it exists; else the first visible; else the first; else none. */
function oracle(list: { id: string; visible: boolean }[], sel: string | null): string | null {
  if (sel !== null && list.some((t) => t.id === sel)) return sel;
  const vis = list.filter((t) => t.visible);
  if (vis.length > 0) return vis[0].id;
  return list.length > 0 ? list[0].id : null;
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

test('the current trace follows the rule for every order, visibility and choice of up to four traces', () => {
  let cases = 0;
  for (let n = 0; n <= 4; n++) {
    const ids = ['a', 'b', 'c', 'd'].slice(0, n);
    for (const order of permutations(ids)) {
      for (let mask = 0; mask < 1 << n; mask++) {
        const list = order.map((id, i) => cfg(id, (mask & (1 << i)) !== 0));
        for (const sel of [null, 'gone', ...ids]) {
          const want = oracle(list, sel);
          assert.equal(currentTraceConfig(list, sel)?.id ?? null, want, `${JSON.stringify(list)} sel ${sel}`);
          assert.equal(currentTrace(list.map((c) => ({ config: c })), sel)?.config.id ?? null, want);
          cases++;
        }
      }
    }
  }
  assert.ok(cases > 2000);
});

test('a fresh file: no choice names the first visible trace, and the mode default is the same trace', () => {
  const traces = [tr('a'), tr('b')];
  assert.equal(currentTrace(traces, null)?.config.id, 'a');
  assert.equal(currentTrace(traces, undefined)?.config.id, 'a');
  const hist = { mode: 'histogram' as const, histogram: { traceId: null }, eye: { traceId: null } } as unknown as Parameters<typeof pickModeTrace>[1];
  assert.equal(pickModeTrace(traces, hist), currentTrace(traces, null));
  // A new figure has no `traceId` at all: the same trace, so the dock's histogram table has its row (BL769).
  const fresh = { mode: 'histogram' as const, histogram: {}, eye: {} } as unknown as Parameters<typeof pickModeTrace>[1];
  assert.equal(pickModeTrace(traces, fresh), currentTrace(traces, null));
  assert.equal(pickModeTrace(traces, { ...fresh, mode: 'eye' }), currentTrace(traces, null));
  assert.equal(firstVisibleTrace(traces)?.config.id, 'a');
});

test('hiding keeps the choice, removing falls back to the first visible, reordering and undo follow the document', () => {
  const doc0 = [tr('a'), tr('b'), tr('c')];
  assert.equal(currentTrace(doc0, 'b')?.config.id, 'b');
  // Hidden: the visitor's choice stays (the trace list's eye brings it back).
  const hidden = [tr('a'), tr('b', false), tr('c')];
  assert.equal(currentTrace(hidden, 'b')?.config.id, 'b');
  // No choice and the first trace hidden: the first visible, not the first in the list.
  assert.equal(currentTrace([tr('a', false), tr('b'), tr('c')], null)?.config.id, 'b');
  // Removed: the first visible in the document's order.
  const removed = [tr('a', false), tr('c')];
  assert.equal(currentTrace(removed, 'b')?.config.id, 'c');
  // Reordered: the order of the document, which the data core lays out.
  assert.equal(currentTrace([tr('c'), tr('a')], 'gone')?.config.id, 'c');
  // Undo restores the document, so the same answer as before.
  assert.equal(currentTrace(doc0, 'b')?.config.id, 'b');
  // Nothing visible: the choice, else the first trace; nothing at all: none.
  assert.equal(currentTrace([tr('a', false), tr('b', false)], null)?.config.id, 'a');
  assert.equal(currentTrace([], 'a'), null);
});

test('the mode default: a chosen hidden trace gives way to the first visible', () => {
  const eye = { mode: 'eye' as const, histogram: { traceId: null }, eye: { traceId: 'a' } } as unknown as Parameters<typeof pickModeTrace>[1];
  assert.equal(pickModeTrace([tr('a', false), tr('b'), tr('c')], eye)?.config.id, 'b');
  assert.equal(pickModeTrace([tr('a'), tr('b')], eye)?.config.id, 'a');
  assert.equal(pickModeTrace([tr('a', false)], eye), null);
});
