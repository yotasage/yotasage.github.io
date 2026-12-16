// U4d-1 (D38): the headline strip's model. The seven presets hold D38's figures; a stored strip loses only its bad
// parts; each edit is one labelled undo entry and the session carries the strip; and on real analyses every tile
// shows exactly its home's value (the rail row's value, a part of its sub-line, or the Harmonics table's level), with
// a sub-line in words, or "—" with the reason when the analysis does not compute its figure.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from './metrics/analyze';
import { fmtDb } from './format';
import type { AnalysisResult, Setup } from './types';
import {
  defaultStrip,
  editStrip,
  loadStrip,
  PRESET_TILES,
  presetStrip,
  sanitizeStrip,
  STRIP_FIGURES,
  STRIP_PRESETS,
  STRIP_STORAGE_KEY,
  toggleFigure,
  type StripDoc,
  type StripFigure,
} from './strip';
import { moveTile, offeredFigures, presetOf, removeTile, saveStrip, setTileUnit, stripLabel, tileView } from './stripView';
import { createFftState, createFftStore, selectStrip, selectUndoLabel } from './state/store';
import { parseSession, serializeSession } from './state/session';
import { en as enStrip } from '../ui/i18n/fftStrip';
import { nb as nbStrip } from '../ui/i18n/fftStripNb';
import { en as enView } from '../ui/i18n/fftStripView';
import { nb as nbView } from '../ui/i18n/fftStripViewNb';
import { en as fftEn } from '../ui/i18n/fft';
import { en as enResults } from '../ui/i18n/fftResults';
import { nb as nbResults } from '../ui/i18n/fftResultsNb';
import { metricText } from './resultsWords';

const en: Record<string, string> = { ...enStrip, ...enView };
const nb: Record<string, string> = { ...nbStrip, ...nbView };
const figs = (s: StripDoc) => s.tiles.map((t) => (t.unit ? `${t.fig}:${t.unit}` : t.fig)).join(' ');

/** A memory localStorage. */
function memory(): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

function analyse(setup: Partial<Setup>, tones: number[] = [1]): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5);
  for (let i = 0; i < n; i++) {
    let v = 0.01;
    tones.forEach((a, k) => (v += 0.4 * a * Math.sin((2 * Math.PI * (127 + 40 * k) * i) / n + 0.2 * k)));
    v += 0.004 * Math.sin((2 * Math.PI * 381 * i) / n) + 0.002 * Math.sin((2 * Math.PI * 254 * i) / n) + 1e-4 * rnd();
    x[i] = v;
  }
  const base = createDefaultSetup({ fs: 1e6, n, fullScale: 1, ...setup });
  return runAnalysis({ datasetName: 'tone.csv', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: base });
}

const DEV = /\b[a-z][a-z0-9]*(?:-[a-z0-9]+)*:[^\s/]|\.\.H\d|\bH2\.\.Hn\b|\b(?:excl|incl)-|\bfs-corr\b|\bnon-harm\b|\bfolded-bins\b|log-of-mean-power|all-noise-as-jitter|-SNDR\b/;
const words = (dict: Record<string, string>) => (key: string, params?: Record<string, string | number>) => {
  const w = dict[key] ?? (fftEn as Record<string, string>)[key];
  assert.ok(w !== undefined, `no words for ${key}`);
  return w.replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));
};

describe('presets (D38)', () => {
  it('hold the figures D38 names, ADC first and the default', () => {
    assert.equal(figs(defaultStrip()), 'M-SNR M-SNDR M-ENOB M-SFDR M-THD M-FUND');
    assert.equal(figs(presetStrip('dac')), 'M-SNR M-SNDR M-ENOB M-SFDR M-THD M-FUND M-NF M-IMD');
    assert.equal(figs(presetStrip('fom')), 'M-ENOB M-SNDR M-FOMW M-FOMS M-SFDR M-JIT');
    assert.equal(figs(presetStrip('rf')), 'M-IMD M-IP3 M-SFDR M-NF M-NINT M-FUND');
    assert.equal(figs(presetStrip('audio')), 'M-THDN M-THD M-SNR H-2 H-3 M-FUND');
    assert.equal(figs(presetStrip('ilv')), 'M-ILV M-SFDR M-SNDR M-ENOB');
    assert.equal(figs(presetStrip('power')), 'M-FUND M-FUND.level M-THD:pct H-2 H-3 M-STAT.rms');
    for (const p of STRIP_PRESETS) assert.equal(presetOf(presetStrip(p)), p);
  });
  it('an edit makes the strip Custom, and editing it back names the preset again', () => {
    const s = toggleFigure(defaultStrip(), 'M-NF');
    assert.equal(presetOf(s), 'custom');
    assert.equal(presetOf(toggleFigure(s, 'M-NF')), 'adc');
    assert.equal(presetOf(setTileUnit(defaultStrip(), 4, 'pct')), 'custom');
  });
});

describe('edits and labels', () => {
  it('toggle, remove, move and unit change only what they say', () => {
    const s = defaultStrip();
    assert.equal(figs(toggleFigure(s, 'H-2')), 'M-SNR M-SNDR M-ENOB M-SFDR M-THD M-FUND H-2');
    assert.equal(figs(toggleFigure(s, 'M-SNR')), 'M-SNDR M-ENOB M-SFDR M-THD M-FUND');
    assert.equal(figs(removeTile(s, 5)), 'M-SNR M-SNDR M-ENOB M-SFDR M-THD');
    assert.equal(figs(moveTile(s, 0, 3)), 'M-SNDR M-ENOB M-SFDR M-SNR M-THD M-FUND');
    assert.equal(figs(moveTile(s, 5, -4)), 'M-FUND M-SNR M-SNDR M-ENOB M-SFDR M-THD');
    assert.equal(moveTile(s, 2, 2), s);
    assert.equal(figs(setTileUnit(s, 4, 'pct')), 'M-SNR M-SNDR M-ENOB M-SFDR M-THD:pct M-FUND');
    assert.equal(setTileUnit(s, 0, 'pct'), s, 'SNR has one unit');
  });
  it('labels name the change', () => {
    const s = defaultStrip();
    assert.deepEqual(stripLabel(s, presetStrip('audio')), { key: 'fft.undo.stripPreset', params: { preset: 'audio' } });
    assert.deepEqual(stripLabel(s, toggleFigure(s, 'M-NF')), { key: 'fft.undo.stripAdd', params: { fig: 'M-NF' } });
    assert.deepEqual(stripLabel(s, toggleFigure(s, 'M-ENOB')), { key: 'fft.undo.stripRemove', params: { fig: 'M-ENOB' } });
    assert.deepEqual(stripLabel(s, moveTile(s, 0, 4)), { key: 'fft.undo.stripMove', params: { fig: 'M-SNR' } });
    assert.deepEqual(stripLabel(s, setTileUnit(s, 4, 'pct')), { key: 'fft.undo.stripUnit', params: { fig: 'M-THD', unit: 'pct' } });
    // DAC from ADC adds two: the preset's name.
    assert.deepEqual(stripLabel(s, presetStrip('dac')), { key: 'fft.undo.stripPreset', params: { preset: 'dac' } });
  });
  it('each change is one undo entry in the store, and undo and redo bring it back', () => {
    const store = createFftStore(createFftState());
    const before = selectStrip(store.getState());
    const next = presetStrip('rf');
    editStrip(store, () => next, stripLabel);
    const n = store.getState().history.past.length;
    editStrip(store, () => presetStrip('rf'), stripLabel);
    assert.equal(store.getState().history.past.length, n, 'no entry when nothing changes');
    assert.equal(figs(selectStrip(store.getState())), figs(next));
    assert.deepEqual(selectUndoLabel(store.getState()), { key: 'fft.undo.stripPreset', params: { preset: 'rf' } });
    store.dispatch({ type: 'undo' });
    assert.equal(figs(selectStrip(store.getState())), figs(before));
    store.dispatch({ type: 'redo' });
    assert.equal(figs(selectStrip(store.getState())), figs(next));
  });
});

describe('kept settings', () => {
  it('a stored strip loses only its unknown figures, repeats and units a figure does not have', () => {
    const problems: string[] = [];
    const s = sanitizeStrip({ tiles: [{ fig: 'M-SNR' }, { fig: 'M-BOGUS' }, { fig: 'M-SNR' }, { fig: 'M-THD', unit: 'pct' }, { fig: 'M-ENOB', unit: 'pct' }, 'x', { fig: '__proto__' }] }, problems);
    assert.equal(figs(s), 'M-SNR M-THD:pct M-ENOB');
    assert.deepEqual(problems, ['strip.tiles']);
    const p2: string[] = [];
    assert.equal(figs(sanitizeStrip('nope', p2)), figs(defaultStrip()));
    assert.deepEqual(p2, ['strip']);
    assert.equal(figs(sanitizeStrip({ tiles: [] })), '', 'an empty strip is kept');
    assert.equal(sanitizeStrip({ tiles: Array.from({ length: 500 }, () => ({ fig: 'M-SNR' })) }).tiles.length, 1);
  });
  it('its own key: written on a change, read back, a wrong version or text gives the default', () => {
    const st = memory();
    const custom = setTileUnit(toggleFigure(presetStrip('audio'), 'C-POWER'), 1, 'pct');
    saveStrip(st, custom);
    assert.equal(st.map.get(STRIP_STORAGE_KEY), JSON.stringify({ v: 1, tiles: custom.tiles }));
    assert.equal(figs(loadStrip(st)), figs(custom));
    st.setItem(STRIP_STORAGE_KEY, JSON.stringify({ v: 2, tiles: [] }));
    assert.equal(figs(loadStrip(st)), figs(defaultStrip()));
    st.setItem(STRIP_STORAGE_KEY, '{');
    assert.equal(figs(loadStrip(st)), figs(defaultStrip()));
    assert.equal(figs(loadStrip(null)), figs(defaultStrip()));
  });
  it('the session file carries the strip, and a session without one gets the default', () => {
    const custom = moveTile(toggleFigure(presetStrip('power'), 'M-NF'), 6, 0);
    const state = createFftState();
    const text = serializeSession({ ...state, history: { ...state.history, present: { ...state.history.present, strip: custom } } });
    const back = parseSession(text);
    assert.ok(back.ok);
    if (back.ok) assert.equal(figs(back.doc.strip), figs(custom));
    const old = JSON.parse(text);
    delete old.doc.strip;
    const back2 = parseSession(JSON.stringify(old));
    assert.ok(back2.ok);
    if (back2.ok) assert.equal(figs(back2.doc.strip), figs(defaultStrip()));
  });
  it('Customize offers every figure, the band\'s only while A and B are placed or when on the strip', () => {
    assert.equal(offeredFigures(defaultStrip(), false).length, STRIP_FIGURES.length - 2);
    assert.equal(offeredFigures(defaultStrip(), true).length, STRIP_FIGURES.length);
    assert.ok(offeredFigures(toggleFigure(defaultStrip(), 'C-SNR'), false).includes('C-SNR'));
  });
});

describe('what a tile shows', () => {
  const single = analyse({ bits: 12 });
  const two = analyse({ twoToneMode: true, powerWatts: 1e-3 }, [1, 1]);
  const ilv = analyse({ interleaveChannels: 4 });
  const band = { power: '-12.30 dBFS', snr: '61.20 dB' };
  const homeText = (r: AnalysisResult, fig: StripFigure) => {
    const metric = fig === 'M-FUND.level' ? 'M-FUND' : fig === 'M-STAT.rms' ? 'M-STAT' : fig;
    const m = r.metrics.find((x) => x.id === metric);
    return m ? { value: m.unit ? `${m.formatted} ${m.unit}` : m.formatted, parts: (m.secondary ?? '').split(/ · |: /) } : null;
  };

  for (const [name, r] of [['single tone, 12 bits', single], ['two tones with a power', two], ['four interleaved channels', ilv]] as const) {
    it(`${name}: every figure's value is exactly its home's, or "—" with a reason; sub-lines in words (EN and NB)`, () => {
      for (const fig of STRIP_FIGURES) {
        for (const unit of [undefined, 'pct' as const]) {
          if (unit && fig !== 'M-THD' && fig !== 'M-THDN') continue;
          const v = tileView(r, { fig, unit }, band);
          if (v.value === null) {
            assert.ok(v.why, `${fig}: a reason`);
            assert.equal(v.main, '—');
          } else if (v.home.kind === 'harmonic') {
            const order = v.home.order;
            const h = r.harmonics.find((x) => x.order === order)!;
            assert.equal(v.value, fmtDb(h.dbc, 2, 'dBc'), fig);
          } else if (v.home.kind === 'cursor') {
            assert.equal(v.value, fig === 'C-POWER' ? band.power : band.snr);
          } else {
            const home = homeText(r, fig)!;
            if (v.match === 'value') assert.equal(v.value, home.value, fig);
            else assert.ok(home.parts.includes(v.value), `${fig}${unit ? ` in ${unit}` : ''}: "${v.value}" is a part of "${home.parts.join(' | ')}"`);
          }
          if (v.value !== null) assert.equal(`${v.main}${v.unit ? ` ${v.unit}` : ''}`, v.value, `${fig}: the large type and its unit read as the value`);
          for (const dict of [en, nb] as Record<string, string>[]) {
            const p = v.value === null ? v.why : v.sub;
            if (!p) continue;
            const text = words(dict)(p.key, p.params);
            assert.ok(!/[{}]/.test(text) && !DEV.test(text), `${fig}: "${text}"`);
          }
        }
      }
    });
  }

  it('the figures a single tone does not have say why', () => {
    const why = (r: AnalysisResult, fig: StripFigure, b: typeof band | null = null) => tileView(r, { fig }, b).why?.key;
    assert.equal(why(single, 'M-IMD'), 'fft.strip.why.twoTone');
    assert.equal(why(single, 'M-IP3'), 'fft.strip.why.twoTone');
    assert.equal(why(single, 'M-ILV'), 'fft.strip.why.interleave');
    assert.equal(why(single, 'M-FOMW'), 'fft.strip.why.power');
    assert.equal(why(single, 'C-POWER'), 'fft.strip.why.cursors');
    assert.equal(why(single, 'C-SNR', { power: '-1.00 dBFS', snr: null } as never), 'fft.strip.why.bandSnr');
    assert.notEqual(tileView(two, { fig: 'M-IMD' }, null).value, null);
    assert.notEqual(tileView(two, { fig: 'M-FOMS' }, null).value, null);
  });

  it('the sub-lines say what the presets promise: SFDR its spur, THD the other unit, f₀ coherent or not', () => {
    const t = words(en);
    const sub = (fig: StripFigure, unit?: 'pct') => {
      const p = tileView(single, { fig, unit }, null).sub!;
      return t(p.key, p.params);
    };
    assert.match(sub('M-SFDR'), /^(H\d+ at|Spur at) \d/);
    assert.match(sub('M-THD'), /^\d[\d.]* %$/);
    assert.match(sub('M-THD', 'pct'), /^-?\d+\.\d\d dBc?$/);
    assert.match(sub('M-FUND'), /^(Coherent|Non-coherent)$/);
    assert.match(sub('M-SNDR'), /^Ideal 12-bit: \d+\.\d\d dB$/);
    assert.equal(tileView(single, { fig: 'M-THD', unit: 'pct' }, null).unit, '%');
  });

  it('U7c (BL318): SNR with no noise in the record is "> 250 dB" in its row and tile, the words in the sub-line, EN and NB', () => {
    const n = 4096;
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = 0.4 * Math.sin((2 * Math.PI * 127 * i) / n);
    const r = runAnalysis({ datasetName: 'pure.csv', signalLabel: 'pure', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 1 }) });
    assert.ok(r.noise.snrCapped, 'SNR capped');
    const m = r.metrics.find((v) => v.id === 'M-SNR')!;
    for (const [dict, said] of [[{ ...en, ...enResults }, 'No noise in the record'], [{ ...nb, ...nbResults }, 'Ingen støy i opptaket']] as const) {
      const t = words(dict);
      const row = metricText(m, t);
      assert.equal(`${row.formatted} ${row.unit}`, '> 250 dB');
      assert.ok(row.sub?.startsWith(said), String(row.sub));
      const tile = tileView(r, { fig: 'M-SNR' }, null, t);
      assert.equal(tile.value, '> 250 dB', 'the tile is its row value (D35)');
      assert.equal(t(tile.sub!.key, tile.sub!.params), said);
    }
  });
});

describe('words', () => {
  it('every figure and preset is named in EN and NB', () => {
    for (const f of STRIP_FIGURES) for (const d of [en, nb] as Record<string, string>[]) assert.ok(d[`fft.strip.fig.${f}`], f);
    for (const p of [...STRIP_PRESETS, 'custom']) for (const d of [en, nb] as Record<string, string>[]) assert.ok(d[`fft.strip.preset.${p}`], p);
    // D38's seven and U7g's two-tone preset.
    assert.equal(Object.keys(PRESET_TILES).length, 8);
  });
});
