// K27d: the page state (components/Inl/useInlSession.ts) while the core is busy: a regrouping's answer (join, split,
// move, remove) is shown also when another setting was changed before it came (the fix of 75fd8867). The hook runs here
// on a small dispatcher of React's hooks (state, refs, effects, memo) and on the real core in this thread, with the
// core's `group` answers held back until the test lets them go.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import * as React from 'react';
import { useInlSession, type InlSession } from '../../components/Inl/useInlSession';
import type { FileInput, GroupEdit, LogsPayload } from './worker/protocol';
import { ownerPairSpec, synthPair } from './synth';
import { InlClient } from './worker/client';
import { localHost } from './worker/local';

interface Slot {
  v?: unknown;
  set?: (next: unknown) => void;
  deps?: readonly unknown[];
  off?: (() => void) | null;
}

/** Runs a hook as React would: renders after each state change (in a microtask), effects after the render. */
function mount<T>(hook: () => T): { now(): T; unmount(): void } {
  const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const slots: Slot[] = [];
  let at = 0;
  let out!: T;
  let due = false;
  let live = true;
  let effects: Array<() => void> = [];
  const slot = () => (slots[at++] ??= {});
  const changed = (s: Slot, deps?: readonly unknown[]) => !deps || !s.deps || deps.some((d, i) => !Object.is(d, s.deps![i]));
  const memo = (make: () => unknown, deps?: readonly unknown[]) => {
    const s = slot();
    if (changed(s, deps)) Object.assign(s, { v: make(), deps });
    return s.v;
  };
  const H = {
    useState(init: unknown) {
      const s = slot();
      if (!s.set) {
        s.v = typeof init === 'function' ? (init as () => unknown)() : init;
        s.set = (next) => {
          const v = typeof next === 'function' ? (next as (q: unknown) => unknown)(s.v) : next;
          if (Object.is(v, s.v)) return;
          s.v = v;
          if (!due) {
            due = true;
            queueMicrotask(render);
          }
        };
      }
      return [s.v, s.set];
    },
    useRef: (v: unknown) => memo(() => ({ current: v }), []),
    useCallback: (f: unknown, deps: readonly unknown[]) => memo(() => f, deps),
    useMemo: memo,
    useEffect(f: () => void | (() => void), deps?: readonly unknown[]) {
      const s = slot();
      if (!changed(s, deps)) return;
      s.deps = deps;
      effects.push(() => {
        s.off?.();
        s.off = f() || null;
      });
    },
  };
  function render(): void {
    due = false;
    if (!live) return;
    const before = internals.H;
    internals.H = H;
    at = 0;
    try {
      out = hook();
    } finally {
      internals.H = before;
    }
    const run = effects;
    effects = [];
    for (const f of run) f();
  }
  render();
  return {
    now: () => out,
    unmount: () => {
      live = false;
      for (const s of slots) s.off?.();
    },
  };
}

// spawn.ts holds `import.meta` for the worker, which Node cannot load as CommonJS: the hook gets the client made here.
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (s, c, next) => s.endsWith('/lib/inl/worker/spawn')
  ? { url: 'data:text/javascript,export const openInlClient = () => globalThis.inlTestClient();', shortCircuit: true } : next(s, c);`)}`);

const g = globalThis as unknown as { window?: unknown; inlTestClient?: () => Promise<InlClient> };

function files(): FileInput[] {
  const { p, n } = synthPair(ownerPairSpec({ codes: 8, dwell: 60, runs: 2, filesPerLog: 1 }));
  return [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
}

async function until(what: string, ok: () => boolean): Promise<void> {
  for (let i = 0; i < 1200; i++) {
    if (ok()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.fail(`waited too long: ${what}`);
}

/** The session with A and B open and analysed; every `group` answer from here on waits in `held` until it is let go. */
async function opened(): Promise<{ x(): InlSession; held: Array<() => void>; end(): void }> {
  g.window = { location: { search: '' } };
  const core = new InlClient(localHost());
  const held: Array<() => void> = [];
  const group = core.group.bind(core);
  core.group = (edits, times) => {
    const job = group(edits, times);
    const result = job.result.then((p) => new Promise<LogsPayload>((r) => held.push(() => r(p))));
    return { ...job, result, cancel: () => job.cancel() };
  };
  g.inlTestClient = async () => core;
  const h = mount(() => useInlSession());
  h.now().openFiles(files());
  await until('the logs and their results', () => h.now().logs?.logs.length === 2 && !!h.now().result && !h.now().busy);
  return {
    x: h.now,
    held,
    end: () => {
      h.unmount();
      delete g.window;
    },
  };
}

const ids = (x: InlSession) => (x.logs?.logs ?? []).map((l) => l.id);

test('K27d (75fd8867): a remove made while the core is busy shows its result though another setting changed before it came', async () => {
  const { x, held, end } = await opened();
  try {
    const [a, b] = x().logs!.logs;
    const remove: GroupEdit = { kind: 'remove', parts: b.parts };
    x().commitWith('remove', (cur) => ({ ...cur, edits: [...cur.edits, remove] }));
    await until('the regrouping asked for', () => held.length === 1);
    assert.deepEqual(ids(x()), [a.id, b.id], 'the answer is not in yet');
    x().commitWith('flags', (cur) => ({ ...cur, flagsIn: true }));
    x().commitWith('name', (cur) => ({ ...cur, names: { ...cur.names, [a.id]: 'DUT' } }));
    held[0]();
    await until('the log taken out', () => ids(x()).length === 1 && !x().busy);
    assert.deepEqual(ids(x()), [a.id]);
    assert.deepEqual(x().logs!.removed, [b.id]);
    assert.deepEqual(x().result!.logs.map((l) => l.log), [a.id], 'and the results are of what is left');
    assert.equal(x().edit.flagsIn, true);
    assert.equal(x().edit.names[a.id], 'DUT');
    assert.equal(x().result!.pairs.length, 0);
  } finally {
    end();
  }
});

test('K27d (75fd8867): a regrouping another one replaced is dropped, in whichever order the answers come', async () => {
  const { x, held, end } = await opened();
  try {
    const [a, b] = x().logs!.logs;
    x().commitWith('remove', (cur) => ({ ...cur, edits: [{ kind: 'remove', parts: b.parts }] }));
    await until('the first regrouping asked for', () => held.length === 1);
    x().undo();
    await until('the second regrouping asked for', () => held.length === 2);
    held[1]();
    await until('both logs analysed again', () => !x().busy && x().result!.logs.length === 2);
    held[0]();
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(ids(x()), [a.id, b.id], 'the late answer of the undone remove changes nothing');
    assert.deepEqual(x().logs!.removed, []);
  } finally {
    end();
  }
});
