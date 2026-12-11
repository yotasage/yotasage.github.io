// U8d-3 (D43): a note's style. The session check keeps each good field and drops only a bad one, named; a value equal to
// the drawing's default is not stored; a style change is one undo entry with its words in English and Norwegian, none
// for a no-op, Reset clears every field; the figure copies the fields onto the plotter's annotation (an unstyled note's
// annotation is the U8d-1 object, key for key), and SVG, PDF, TikZ and matplotlib draw a vermilion, normal-weight,
// centred, 16 px text box with a sky-blue fill at 50 %, a 2 px border and 12 px padding with those values.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';

import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { defaultDoc, type FftNote } from '../state/doc';
import type { AnalysisResult } from '../types';
import { sanitizeNotes, withNotes } from '../state/notesCheck';
import { NOTE_STYLE_RESET, noteColour, noteStyleEdit, styledNote } from '../state/noteStyle';
import { createFftState, reduceFft, selectUndoLabel } from '../state/store';
import { parseSession, serializeSession } from '../state/session';
import { en } from '../../ui/i18n/fftFigure';
import { nb } from '../../ui/i18n/fftFigureNb';
import { runStepsAsync } from '../../plotter/scene/steps';
import { englishWords, type FftView } from './figure';
import { exportFigureOf, figureFileSteps } from './figureExport';
import { notePlaces, sceneFigure } from './scene';

(globalThis as Record<string, unknown>).ImageData ??= class {};

const VIEW: FftView = {
  tab: 'spectrum',
  yUnit: 'dBFS',
  scale: 'tone',
  xScale: 'linear',
  xLim: null,
  yLim: null,
  markers: true,
  idealFloor: false,
  noiseFloor: false,
  windowView: 'shape',
  windowCompare: null,
  windowed: false,
  windowAtF0: false,
};

const box: FftNote = { id: 'n1', kind: 'textbox', tab: 'spectrum', x: 1, y: 2, text: 'Styled', unit: 'dBFS', scale: 'tone' };
const arrow: FftNote = { id: 'n2', kind: 'arrow', tab: 'time', x: 1, y: 2, x2: 3, y2: 4, text: 'Tip' };
const STYLE = { color: '#d55e00', bgColor: '#56b4e9', fontSize: 16, fontWeight: 'normal', textAlign: 'center', bgOpacity: 0.5, borderWidth: 2, padding: 12 } as const;

describe('note style in the session (U8d-3)', () => {
  it('every good field is kept (colours as lowercase hex), each bad one dropped and named, the note kept', () => {
    const problems: string[] = [];
    const out = sanitizeNotes([{ ...box, ...STYLE, color: '#D55E00' }, { ...arrow, color: 'rgb(0, 114, 178)', fontSize: 9 }], problems)!;
    assert.deepEqual(out[0], { ...box, ...STYLE });
    assert.deepEqual(out[1], { ...arrow, color: '#0072b2', fontSize: 9 });
    assert.deepEqual(problems, []);
    const p2: string[] = [];
    const bad = sanitizeNotes(
      [
        { ...box, color: 'url(#x)', bgColor: '"><script>', fontSize: 999, fontWeight: 'heavy', textAlign: 'justify', bgOpacity: 2, borderWidth: -1, padding: Number.NaN },
        { ...arrow, textAlign: 'center', padding: 4, bgOpacity: 0.5, borderWidth: 1, fontSize: 5 },
        { ...box, id: 'n3', fontSize: 11.5, fontWeight: 'bold', textAlign: 'left', bgOpacity: 0.94, borderWidth: 1.25, padding: 8 },
      ],
      p2,
    )!;
    assert.deepEqual(out.length, 2);
    assert.deepEqual(bad[0], box, 'a text box with every field bad is kept unstyled');
    assert.deepEqual(bad[1], arrow, 'an arrow keeps none of a text box\'s fields');
    assert.deepEqual(bad[2], { ...box, id: 'n3' }, 'defaults are not stored');
    assert.deepEqual(p2, [
      ...['color', 'bgColor', 'fontSize', 'fontWeight', 'textAlign', 'bgOpacity', 'borderWidth', 'padding'].map((k) => `notes.0.${k}`),
      ...['fontSize', 'textAlign', 'bgOpacity', 'borderWidth', 'padding'].map((k) => `notes.1.${k}`),
    ]);
  });

  it('the session round trip keeps the style', () => {
    const doc = { ...defaultDoc(), notes: [{ ...box, ...STYLE }, { ...arrow, color: '#000000', bgColor: '#ffffff', fontWeight: 'normal' as const }] };
    const back = withNotes(parseSession(serializeSession(createFftState({ doc }))) as Parameters<typeof withNotes>[0]);
    assert.deepEqual(back.doc.notes, doc.notes);
    assert.deepEqual(back.problems, []);
  });

  it('noteColour reads what the plotter reads and nothing else', () => {
    assert.equal(noteColour('#ABC'), '#aabbcc');
    assert.equal(noteColour('rgba(255, 0, 0, 0.5)'), '#ff000080');
    assert.equal(noteColour('red'), '#ff0000');
    for (const v of ['url(x)', '#12', 'rgb(1,2)', 3, null, 'x'.repeat(100)]) assert.equal(noteColour(v), null);
  });
});

describe('note style edits (U8d-3)', () => {
  it('each change is one entry "Style note" / "Style arrow"; a no-op none; Reset clears every field', () => {
    let s = createFftState({ doc: { ...defaultDoc(), notes: [box, arrow] } });
    const entries = () => s.history.past.length;
    s = reduceFft(s, noteStyleEdit('n1', 'textbox', { fontSize: 16 }));
    assert.equal(entries(), 1);
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.noteStyle' });
    s = reduceFft(s, noteStyleEdit('n1', 'textbox', { fontSize: 16 }));
    assert.equal(entries(), 1, 'the same value: no entry');
    s = reduceFft(s, noteStyleEdit('n1', 'textbox', { fontSize: 99 }));
    assert.equal(entries(), 1, 'a value out of bounds: no entry');
    s = reduceFft(s, noteStyleEdit('n2', 'arrow', { textAlign: 'center' }));
    assert.equal(entries(), 1, 'a text box\'s field on an arrow: no entry');
    s = reduceFft(s, noteStyleEdit('n2', 'arrow', { color: '#D55E00' }));
    assert.deepEqual(selectUndoLabel(s), { key: 'fft.undo.arrowStyle' });
    assert.equal(s.history.present.notes![1].color, '#d55e00');
    s = reduceFft(s, noteStyleEdit('n1', 'textbox', { fontSize: 11.5 }));
    assert.ok(!('fontSize' in s.history.present.notes![0]), 'the default clears the field');
    s = reduceFft(s, noteStyleEdit('n1', 'textbox', STYLE));
    s = reduceFft(s, noteStyleEdit('n1', 'textbox', NOTE_STYLE_RESET));
    assert.deepEqual(s.history.present.notes![0], box);
    s = reduceFft(s, { type: 'undo' });
    assert.deepEqual(s.history.present.notes![0], { ...box, ...STYLE });
    assert.equal(en['fft.undo.noteStyle'], 'Style note');
    assert.equal(en['fft.undo.arrowStyle'], 'Style arrow');
    assert.equal(nb['fft.undo.noteStyle'], 'Formater notat');
    assert.equal(nb['fft.undo.arrowStyle'], 'Formater pil');
  });

  it('styledNote keeps the note\'s other fields', () => {
    assert.deepEqual(styledNote(arrow, { fontWeight: 'normal', padding: 4 }), { ...arrow, fontWeight: 'normal' });
  });
});

function tone(): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = (2 * Math.PI * 101 * i) / n + 0.3;
    x[i] = 0.9 * Math.sin(p) + 2e-3 * Math.sin(2 * p) + 1e-5 * Math.sin(i * 1.7);
  }
  return runAnalysis({ datasetName: 'tone', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 2 }) });
}

describe('note style in the figure and every export (U8d-3)', () => {
  const r = tone();
  const bare = sceneFigure(r, VIEW, englishWords, 900, 500, 'auto', null);
  const [x0, x1] = bare.home.x;
  const [y0, y1] = bare.home.y;
  const plain: FftNote = { ...box, x: x0 + 0.3 * (x1 - x0), y: y0 + 0.6 * (y1 - y0) };
  const styled: FftNote = { ...plain, ...STYLE };
  const figOf = (n: FftNote) => exportFigureOf(r, { ...VIEW, notes: [n] }, englishWords, 'auto');
  const file = async (n: FftNote, kind: 'svg' | 'tikz' | 'mpl' | 'pdf') => (await runStepsAsync(figureFileSteps(figOf(n), kind, 'u8d3'))).blob;

  it('an unstyled note is the U8d-1 annotation, key for key; a styled one carries every field', () => {
    const a = sceneFigure(r, { ...VIEW, notes: [plain] }, englishWords, 900, 500, 'auto', null).figure.annotations[0];
    assert.deepEqual(Object.keys(a), ['id', 'kind', 'x', 'y', 'text', 'color', 'subplot', 'yAxis']);
    const b = sceneFigure(r, { ...VIEW, notes: [styled] }, englishWords, 900, 500, 'auto', null).figure.annotations[0];
    assert.deepEqual(b, { ...a, ...STYLE });
  });

  it('the hit box of a note (noteMarks) follows its size and padding as the drawing does', () => {
    const m = () => 40;
    const at = (n: FftNote) => notePlaces(sceneFigure(r, { ...VIEW, notes: [n] }, englishWords, 900, 500, 'auto', null), false, m)[0].box!;
    const p0 = at(plain);
    const p1 = at(styled);
    assert.equal(p1.w - p0.w, 8, '2 × (12 − 8)');
    assert.equal(p1.h - p0.h, 12, '(22 − 16) + 1.5 × (12 − 8)');
  });

  it('SVG: the text in its colour, size, weight and anchor; the box\'s fill, opacity and border', async () => {
    const svg = await (await file(styled, 'svg')).text();
    const at = svg.indexOf('>Styled</text>');
    const before = svg.slice(Math.max(0, at - 900), at);
    const g = before.slice(before.lastIndexOf('<g '));
    assert.ok(/fill="#d55e00"/i.test(g) && /font-size="16"/.test(g) && /font-weight="400"/.test(g), g);
    assert.ok(/text-anchor="middle"[^>]*$/.test(before), 'centred');
    assert.ok(/<path [^>]*fill="#56b4e9" fill-opacity="0\.5"\/>/i.test(before), 'the fill at 50 %');
    assert.ok(/<path [^>]*fill="none" stroke="#d55e00" stroke-width="2"\/>/i.test(before), 'the border, 2 px, in the colour');
    // Unstyled: the theme's ink, the default 11.5 px and weight 600.
    const plainSvg = await (await file(plain, 'svg')).text();
    const pb = plainSvg.slice(0, plainSvg.indexOf('>Styled</text>'));
    const pg = pb.slice(pb.lastIndexOf('<g '));
    assert.ok(/font-size="11\.5"/.test(pg) && /font-weight="600"/.test(pg) && !/#d55e00/i.test(pg), pg);
  });

  it('PDF: the text drawn in the colour', async () => {
    const bytes = Buffer.from(await (await file(styled, 'pdf')).arrayBuffer());
    const s = bytes.toString('latin1');
    let seen = false;
    for (const m of s.matchAll(/stream\r?\n/g)) {
      const start = m.index! + m[0].length;
      const end = s.indexOf('endstream', start);
      let body = '';
      try {
        body = inflateSync(bytes.subarray(start, end)).toString('latin1');
      } catch {
        continue;
      }
      // #d55e00 = 0.835 0.369 0 (to three places) as the fill colour.
      if (/0\.83\d* 0\.36\d* 0 rg/.test(body) && /0\.33\d* 0\.70\d* 0\.91\d* rg/.test(body)) seen = true;
    }
    assert.ok(seen, 'the text\'s and the box\'s colours as fill colours');
  });

  it('TikZ: the node with the colours, size, weight, alignment, opacity, border and padding', async () => {
    const tex = await (await file(styled, 'tikz')).text();
    const line = tex.split('\n').find((l) => l.includes('{Styled}')) ?? '';
    assert.ok(line.includes('align=center'), line);
    assert.ok(/fill opacity=0\.5\b/.test(line), line);
    assert.ok(/inner sep=[\d.]+pt/.test(line) && /line width=[\d.]+pt/.test(line), line);
    assert.ok(!line.includes('\\bfseries'), `normal weight: ${line}`);
    const plainLine = (await (await file(plain, 'tikz')).text()).split('\n').find((l) => l.includes('{Styled}')) ?? '';
    assert.ok(plainLine.includes('\\bfseries') || plainLine !== line, plainLine);
    assert.ok(/213,\s*94,\s*0|d55e00|0\.835/i.test(tex), 'the text colour defined');
    assert.ok(/86,\s*180,\s*233|56b4e9|0\.337/i.test(tex), 'the fill colour defined');
  });

  it('matplotlib: fontsize, fontweight, multialignment, colours and the box', async () => {
    const zip = unzipSync(new Uint8Array(await (await file(styled, 'mpl')).arrayBuffer()));
    const py = strFromU8(zip[Object.keys(zip).find((k) => k.endsWith('.py'))!]);
    const line = py.split('\n').find((l) => l.includes('"Styled"')) ?? '';
    assert.ok(/fontweight="normal"/.test(line), line);
    assert.ok(/multialignment="center"/.test(line), line);
    assert.ok(/fontsize=11\.52\b/.test(line), `16 px is 11.52 pt: ${line}`);
    assert.ok(/color="#d55e00"/i.test(line), line);
    assert.ok(/fc=to_rgba\("#56b4e9", 0\.5\)/i.test(line), line);
    assert.ok(/lw=1\.44\b/.test(line), `2 px is 1.44 pt: ${line}`);
    assert.ok(/xytext=\(8\.64, 0\)/.test(line), `12 px of padding is 8.64 pt: ${line}`);
  });
});
