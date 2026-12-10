// X2a (R7, research notes-X2-research.md §4): every choice the tool makes on its own, with what it picked and why, in
// word keys (lib/ui/i18n/fftAuto.ts, registered by lib/ui/i18nRegister/fftAuto.ts), and the setup that keeps the
// pick as the visitor's own. A choice is automatic while its fields are not in D18's `owned` (the window: while it is
// 'auto'; f₀: while no hint is typed; the CZT span: while an end is empty). Keep and Back to Auto are the store's
// `auto` DocAction (lib/fft/state/store.ts), built here by `keepAction` and `autoAction` with their change (`keepDoc`,
// `autoDoc`) and undo label, so the reducer's part stays off the first load. Framework-free and off the first load:
// the chips (X2d), the Setup marks and the palette load it.

import type { AnalysisResult, Setup, WindowKind } from './types';
import { LONG_RECORD, defaultDoc, defaultSetupFor, defaultSignalFor, type DatasetMeta, type FftDoc } from './state/doc';
import { whatLabel, type HistoryLabel } from './state/history';
import type { DocAction } from './state/store';

export type AutoId = 'window' | 'estimator' | 'fs' | 'n' | 'start' | 'fullScale' | 'bits' | 'band' | 'twoTone' | 'channels' | 'f0' | 'czt' | 'signal';

/** Words: a key of lib/ui/i18n/fftAuto.ts and its values (numbers raw: the page formats hertz and counts). */
export interface AutoWords {
  key: string;
  params?: Record<string, string | number>;
}

export interface AutoChoice {
  id: AutoId;
  /** The setup fields the choice covers (Back to Auto resets them); none for the signal, which is not a setup field. */
  fields: readonly (keyof Setup)[];
  /** What was picked. */
  value: AutoWords;
  /** Why. */
  reason: AutoWords;
  /** The setup that keeps the pick as the visitor's own (Keep); null when there is nothing to keep yet or at all. */
  keep: Partial<Setup> | null;
  /** A chip on the plot even when nothing else differs (R7): the Auto window, Welch on a long record, an assumed fs. */
  chip: boolean;
}

/** The fs a file without one is read at (doc.ts `defaultSetupFor`). */
export const ASSUMED_FS = 1e6;

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Where a dataset's own value came from: the file, the example or the plotter's send; null when it gave none. */
function source(meta: DatasetMeta, given: boolean): AutoWords {
  if (!given) return { key: 'fft.auto.why.notGiven' };
  return { key: meta.source === 'preset' ? 'fft.auto.why.example' : meta.source === 'received' ? 'fft.auto.why.received' : 'fft.auto.why.file' };
}

const numOrNone = (v: number | null): AutoWords => (v === null ? { key: 'fft.auto.v.none' } : { key: 'fft.auto.v.number', params: { value: v } });

/**
 * The choices automatic now for the active dataset `meta` and the analysis `result` of this document (null while none
 * is shown), most telling first: the window, the estimator, fs, then the rest. Without a dataset there are none.
 */
export function autoChoices(doc: FftDoc, meta: DatasetMeta | null, result: AnalysisResult | null): AutoChoice[] {
  if (!meta) return [];
  const s = doc.setup;
  const own = (k: keyof Setup) => doc.owned.includes(k);
  const d = meta.defaults;
  const out: AutoChoice[] = [];

  if (s.window === 'auto') {
    const c = result?.setup.window === 'auto' ? result.conditions : null;
    if (!c) out.push({ id: 'window', fields: ['window'], value: { key: 'fft.auto.v.windowWait' }, reason: { key: 'fft.auto.why.windowWait' }, keep: null, chip: true });
    else {
      const r = c.windowReason;
      const kaiser = c.window === 'kaiser' && c.kaiserBeta !== null;
      out.push({
        id: 'window',
        fields: ['window'],
        value: kaiser ? { key: 'fft.auto.v.kaiser', params: { beta: c.kaiserBeta as number } } : { key: 'fft.auto.v.rectangular' },
        reason:
          r.id === 'auto-coherent'
            ? { key: 'fft.auto.why.coherent', params: { leakage: r.leakageDbc ?? NaN, margin: r.marginDb ?? NaN } }
            : { key: 'fft.auto.why.kaiser', params: { sidelobe: r.sidelobeDb ?? NaN } },
        // A fixed Kaiser with the picked β gives the same spectrum: Auto's probe only chooses β (autoChoices.test.ts).
        keep: kaiser ? { window: 'kaiser', windowParams: { ...s.windowParams, kaiserBeta: c.kaiserBeta as number } } : { window: c.window as WindowKind },
        chip: true,
      });
    }
  }

  if (!own('estimator')) {
    const long = meta.rows > LONG_RECORD;
    const welch = s.estimator === 'welch';
    out.push({
      id: 'estimator',
      fields: ['estimator', 'welchSegments'],
      value: welch ? { key: 'fft.auto.v.welch', params: { segments: s.welchSegments } } : { key: 'fft.auto.v.dft' },
      reason: { key: long ? 'fft.auto.why.welchLong' : 'fft.auto.why.dftShort', params: { rows: meta.rows, limit: LONG_RECORD } },
      keep: welch ? { estimator: 'welch', welchSegments: s.welchSegments } : { estimator: s.estimator },
      chip: long,
    });
  }

  if (!own('fs')) {
    const assumed = d.fs === null;
    out.push({
      id: 'fs',
      fields: ['fs'],
      value: { key: 'fft.auto.v.hz', params: { hz: s.fs } },
      reason: assumed ? { key: 'fft.auto.why.fsAssumed', params: { hz: ASSUMED_FS } } : source(meta, true),
      keep: { fs: s.fs },
      chip: assumed,
    });
  }
  if (!own('n')) out.push({ id: 'n', fields: ['n'], value: { key: 'fft.auto.v.count', params: { count: s.n } }, reason: { key: 'fft.auto.why.nRows', params: { rows: meta.rows } }, keep: { n: s.n }, chip: false });
  if (!own('start')) out.push({ id: 'start', fields: ['start'], value: { key: 'fft.auto.v.count', params: { count: s.start } }, reason: { key: 'fft.auto.why.start' }, keep: { start: s.start }, chip: false });
  if (!own('fullScale')) out.push({ id: 'fullScale', fields: ['fullScale'], value: numOrNone(s.fullScale), reason: source(meta, d.fullScale !== null), keep: { fullScale: s.fullScale }, chip: false });
  if (!own('bits')) out.push({ id: 'bits', fields: ['bits'], value: numOrNone(s.bits), reason: source(meta, d.bits !== null), keep: { bits: s.bits }, chip: false });
  if (!own('band')) {
    const band = s.band ?? result?.conditions.bandHz ?? [0, s.fs / 2];
    out.push({
      id: 'band',
      fields: ['band'],
      value: { key: 'fft.auto.v.band', params: { from: band[0], to: band[1] } },
      reason: d.band !== null ? source(meta, true) : { key: 'fft.auto.why.bandFull' },
      keep: { band: [band[0], band[1]] },
      chip: false,
    });
  }
  if (!own('twoToneMode'))
    out.push({ id: 'twoTone', fields: ['twoToneMode'], value: { key: s.twoToneMode ? 'fft.auto.v.on' : 'fft.auto.v.off' }, reason: source(meta, d.twoTone), keep: { twoToneMode: s.twoToneMode }, chip: false });
  if (!own('interleaveChannels'))
    out.push({ id: 'channels', fields: ['interleaveChannels'], value: { key: 'fft.auto.v.count', params: { count: s.interleaveChannels } }, reason: source(meta, d.interleaveChannels > 1), keep: { interleaveChannels: s.interleaveChannels }, chip: false });

  if (s.f0Hint === null) {
    const f0 = result?.tone.freqHz;
    out.push({
      id: 'f0',
      fields: ['f0Hint'],
      value: f0 === undefined ? { key: 'fft.auto.v.windowWait' } : { key: 'fft.auto.v.hz', params: { hz: f0 } },
      reason: { key: 'fft.auto.why.f0' },
      keep: f0 === undefined ? null : { f0Hint: f0 },
      chip: false,
    });
  }
  if (s.estimator === 'czt' && (s.cztF1 === null || s.cztF2 === null)) {
    const v = result?.cztView;
    out.push({
      id: 'czt',
      fields: ['cztF1', 'cztF2'],
      value: v ? { key: 'fft.auto.v.band', params: { from: v.f1, to: v.f2 } } : { key: 'fft.auto.v.windowWait' },
      reason: { key: 'fft.auto.why.czt' },
      keep: v ? { cztF1: v.f1, cztF2: v.f2 } : null,
      chip: false,
    });
  }

  const sig = defaultSignalFor(meta);
  if (sameJson(doc.signal, sig))
    out.push({
      id: 'signal',
      fields: [],
      value: sig.colB !== null && sig.kind !== 'single' ? { key: 'fft.auto.v.pair', params: { a: sig.colA + 1, b: sig.colB + 1 } } : { key: 'fft.auto.v.column', params: { a: sig.colA + 1 } },
      reason: { key: sig.kind === 'diff' ? 'fft.auto.why.pair' : 'fft.auto.why.signal' },
      keep: null,
      chip: false,
    });
  return out;
}

/** A label from the change when there is one ("Back to Auto: Window Kaiser β 14 → Auto"), else the choice's own words. */
function labelOf(what: string, id: AutoId): (before: FftDoc, after: FftDoc) => HistoryLabel {
  return (before, after) => {
    const l = whatLabel(what, before, after);
    return l.params?.field === undefined ? { key: 'fft.undo.what', params: { what: `${what}.${id}` } } : l;
  };
}

/** The setup fields changed and the owned list, or `doc` itself when neither changes (no undo entry). */
function withSetup(doc: FftDoc, patch: Partial<Setup>, owned: (keyof Setup)[]): FftDoc {
  const setup = { ...doc.setup, ...patch };
  if (sameJson(setup, doc.setup) && sameJson(owned, doc.owned)) return doc;
  const followed = { ...doc.followed };
  // D18: a visitor's own fs or N waiting as a chip is settled by either way.
  if ('fs' in patch) delete followed.fs;
  if ('n' in patch) delete followed.n;
  return { ...doc, setup, owned, followed };
}

/** Keep: `patch` set and its keys owned (also when no value changes). */
export function keepDoc(doc: FftDoc, patch: Partial<Setup>): FftDoc {
  const keys = (Object.keys(patch) as (keyof Setup)[]).filter((k) => patch[k] !== undefined);
  return withSetup(doc, patch, [...doc.owned, ...keys.filter((k) => !doc.owned.includes(k))]);
}

/** Back to Auto: `fields` set to the active dataset's defaults (the defaults' without one) and no longer owned. */
export function autoDoc(doc: FftDoc, fields: readonly (keyof Setup)[]): FftDoc {
  const meta = doc.datasets.list.find((m) => m.id === doc.datasets.activeId);
  const base = meta ? defaultSetupFor(meta) : defaultDoc().setup;
  const patch: Partial<Setup> = {};
  for (const k of fields) (patch as Record<string, unknown>)[k] = base[k];
  return withSetup(doc, patch, doc.owned.filter((k) => !fields.includes(k)));
}

/** Keep a choice as the visitor's own: its pick is set and its fields owned, one undo entry, also when nothing changes. */
export function keepAction(c: AutoChoice): DocAction | null {
  const keep = c.keep;
  return keep ? { type: 'auto', to: 'own', fields: Object.keys(keep) as (keyof Setup)[], edit: (doc) => keepDoc(doc, keep), label: labelOf('fft.auto.keep', c.id) } : null;
}

/** Back to Auto: the choice's fields are the data's own again and no longer the visitor's, one undo entry. */
export function autoAction(c: Pick<AutoChoice, 'id' | 'fields'>): DocAction | null {
  const fields = c.fields;
  return fields.length ? { type: 'auto', to: 'auto', fields, edit: (doc) => autoDoc(doc, fields), label: labelOf('fft.auto.back', c.id) } : null;
}
