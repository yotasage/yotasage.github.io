// X2c-1: the pending settings link's pure parts (lib/fft/state/linkPending.ts).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ParsedDataset } from '../types';
import { metaOf } from './doc';
import { decodeLink, docFromLink, linkMatches } from './link';
import { encodeLink } from './linkEncode';
import { createFftState, reduceFft, type FftState } from './store';
import { PENDING_LINK_KEY, chosenKeys, findLinkMatch, linkFullDoc, linkNowDoc, linkWaits, readPendingLink, signalFits, writePendingLink } from './linkPending';

function ds(id: string, name: string, cols = 2, rows = 5000): ParsedDataset {
  return {
    id,
    name,
    format: 'csv',
    rows,
    columns: Array.from({ length: cols }, (_, i) => ({ index: i, name: `c${i}`, kind: 'float' as const, min: 0, max: 1, nonFiniteCount: 0, isMonotonic: false })),
    data: Array.from({ length: cols }, () => new Float64Array(rows)),
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: 1e6,
    defaultFullScale: null,
    defaultBits: null,
    defaultBand: null,
    bytes: 80_000,
    fp: 'abc123xyz',
  };
}

function sender(): FftState {
  let s = createFftState();
  s = reduceFft(s, { type: 'openDataset', meta: metaOf(ds('a', 'capture.csv'), 'file') });
  s = reduceFft(s, { type: 'setup', patch: { n: 4096, fs: 2.5e6, start: 100, window: 'hann' } });
  s = reduceFft(s, { type: 'signal', patch: { colA: 1, gain: 2, offset: -0.5 } });
  s = reduceFft(s, { type: 'plot', patch: { tab: 'harmonics' } });
  return s;
}

describe('pending settings link (X2c-1)', () => {
  const link = () => {
    const l = decodeLink(encodeLink(sender().history.present).hash);
    assert.ok(l);
    return l;
  };

  it('a file link waits; an example or no data does not', () => {
    assert.equal(linkWaits(link()), true);
    assert.equal(linkWaits({ data: { preset: 'adc-12bit' } }), false);
    assert.equal(linkWaits({}), false);
  });

  it('applies setup and plot at once, keeping fs, N, Start and the signal', () => {
    const base = createFftState().history.present;
    const now = linkNowDoc(base, link(), docFromLink);
    assert.equal(now.setup?.fs, base.setup.fs);
    assert.equal(now.setup?.n, base.setup.n);
    assert.equal(now.setup?.start, base.setup.start);
    assert.equal(now.setup?.window, 'hann');
    assert.equal(now.plot?.tab, 'harmonics');
    assert.equal('signal' in now, false);
    assert.deepEqual(now.owned, ['window']);
  });

  it('with the open, every part wins over the file\'s, with no followed chip', () => {
    let r = createFftState();
    r = reduceFft(r, { type: 'openDataset', meta: metaOf(ds('b', 'capture.csv'), 'file') });
    const doc = r.history.present;
    const full = linkFullDoc(doc, link(), docFromLink, doc.datasets.list[0]);
    const want = sender().history.present;
    assert.deepEqual(full.setup, want.setup);
    assert.deepEqual(full.signal, want.signal);
    assert.deepEqual(full.followed, {});
    assert.deepEqual([...(full.owned ?? [])].sort(), [...want.owned].sort());
  });

  it('keeps the document\'s signal when the link\'s columns are not in the file', () => {
    const one = metaOf(ds('c', 'capture.csv', 1), 'file');
    assert.equal(signalFits(link().signal!, one), false);
    let r = createFftState();
    r = reduceFft(r, { type: 'openDataset', meta: one });
    assert.equal('signal' in linkFullDoc(r.history.present, link(), docFromLink, one), false);
  });

  it('v1 and v2 links own the fields they chose', () => {
    const def = createFftState().history.present.setup;
    assert.deepEqual(chosenKeys({ ...def, n: 4096, window: 'hann' }).sort(), ['n', 'window']);
  });

  it('finds the same file first, else a file of the same name', () => {
    const l = link();
    const other = metaOf(ds('x', 'other.csv'), 'file');
    const named = metaOf({ ...ds('y', 'capture.csv'), fp: 'zzz' }, 'file');
    const same = metaOf(ds('z', 'capture.csv'), 'file');
    assert.equal(findLinkMatch(l, [other], linkMatches), null);
    const n = findLinkMatch(l, [other, named], linkMatches);
    assert.equal(n?.meta.id, 'y');
    assert.equal(n?.match.kind, 'name');
    assert.deepEqual(n?.match.differs, ['fp']);
    const s = findLinkMatch(l, [named, same], linkMatches);
    assert.equal(s?.meta.id, 'z');
    assert.equal(s?.match.kind, 'same');
  });

  it('keeps the link\'s text in storage and reads back only a link\'s shape', () => {
    const m = new Map<string, string>();
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    writePendingLink(st, '#s=abc_-1');
    assert.equal(readPendingLink(st), '#s=abc_-1');
    m.set(PENDING_LINK_KEY, '#s=<script>');
    assert.equal(readPendingLink(st), null);
    m.set(PENDING_LINK_KEY, '#s=' + 'a'.repeat(5000));
    assert.equal(readPendingLink(st), null);
    writePendingLink(st, null);
    assert.equal(m.has(PENDING_LINK_KEY), false);
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
    assert.equal(readPendingLink(blocked), null);
    writePendingLink(blocked, '#s=a');
  });

  it('a pasted or received dataset\'s link says so and never matches a file', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'openDataset', meta: metaOf({ ...ds('paste-1', 'Pasted (12:00)'), bytes: undefined, fp: undefined }, 'file') });
    const l = decodeLink(encodeLink(s.history.present).hash);
    assert.deepEqual(l?.data, { name: 'Pasted (12:00)', rows: 5000, src: 'pasted' });
    let r = createFftState();
    r = reduceFft(r, { type: 'openDataset', meta: metaOf({ ...ds('handoff-1', 'trace'), bytes: undefined, fp: undefined }, 'received') });
    assert.equal((decodeLink(encodeLink(r.history.present).hash)?.data as { src?: string }).src, 'received');
    const bad = decodeLink('#s=' + Buffer.from(JSON.stringify({ v: 3, setup: {}, data: { name: 'a', src: 'file' } })).toString('base64url'));
    assert.deepEqual(bad?.problems, ['data.src']);
  });
});
