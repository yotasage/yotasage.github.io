// F1 (docs/plotter/notes-F1.md): the spectrogram's frequency axis has a scale of its own, so the time plot is never
// left in log scale by Spectrogram mode; a figure saved before F1 (log in `yLeftScale`) opens with the same spectrogram
// and a linear time plot; entering or leaving the mode drops the left Y zoom, in the same undo entry.
import assert from 'node:assert/strict';
import test from 'node:test';
import { uniformAxis } from './data/timeAxis';
import { computePlotLayout } from './layout';
import { createBaseFigure } from './presets';
import { activeFigure, createFigureState, createSession, figureForRender, reduceSession } from './session';
import { crossesSpectrogram, specFreqLog, yLeftLogShown, yLeftScalePatch } from './specScale';
import { makeTrace } from './traceData';
import type { FigureConfig, ResolvedTrace, TraceConfig } from './types';
import { Checker } from './validate';
import { checkFigure } from './validateFigure';

function tone(): ResolvedTrace {
  const n = 8192;
  const values = new Float64Array(n);
  for (let i = 0; i < n; i++) values[i] = 1 + Math.sin((2 * Math.PI * 1000 * i) / 48000);
  const cfg = { id: 'a', datasetId: 'a', channelId: 'a', label: 'a', visible: true, yAxis: 'left', subplot: 0, unit: 'V' } as unknown as TraceConfig;
  return makeTrace(cfg, uniformAxis(0, 1 / 48000, n), values, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
}

test('F1: the frequency scale is its own; the time plot keeps its Y scale', () => {
  const tr = tone();
  const line = createBaseFigure({ mode: 'line' });
  const spec: FigureConfig = { ...line, mode: 'spectrogram', ...yLeftScalePatch({ ...line, mode: 'spectrogram' }, 'log') };
  assert.equal(spec.yLeftScale, 'linear', 'the time plot scale is untouched');
  assert.equal(specFreqLog(spec), true);
  assert.equal(yLeftLogShown(spec), true);
  assert.equal(computePlotLayout([tr], spec, 900, 500).subplots[0].yLeft.log, true, 'log frequency axis');
  const back: FigureConfig = { ...spec, mode: 'line' };
  assert.equal(yLeftLogShown(back), false);
  assert.equal(computePlotLayout([tr], back, 900, 500).subplots[0].yLeft.log, false, 'the time plot is linear again');
  // A time plot in log stays log, and its log does not reach the spectrogram.
  const logLine: FigureConfig = { ...line, ...yLeftScalePatch(line, 'log') };
  assert.equal(logLine.yLeftScale, 'log');
  assert.equal(computePlotLayout([tr], { ...logLine, mode: 'spectrogram' }, 900, 500).subplots[0].yLeft.log, false);
  assert.equal(computePlotLayout([tr], { ...spec, yLeftScale: 'log', mode: 'line' }, 900, 500).subplots[0].yLeft.log, true);
  assert.ok(crossesSpectrogram('line', 'spectrogram') && crossesSpectrogram('spectrogram', 'eye'));
  assert.ok(!crossesSpectrogram('line', 'eye') && !crossesSpectrogram('spectrogram', 'spectrogram') && !crossesSpectrogram('line', undefined));
});

test('F1: a figure saved before F1 with a log frequency axis opens sensibly', () => {
  const c = new Checker();
  const old = JSON.parse(JSON.stringify({ ...createBaseFigure(), mode: 'spectrogram', yLeftScale: 'log' }));
  const f = checkFigure(c, 'f', old);
  assert.equal(c.count, 0, 'no repair counted');
  assert.equal(f.spectrogram?.freqScale, 'log', 'the same spectrogram');
  assert.equal(f.yLeftScale, 'linear', 'and a linear time plot');
  // Saved after F1: kept as it is (a log time plot under a linear spectrogram).
  const c2 = new Checker();
  const now = checkFigure(c2, 'f', JSON.parse(JSON.stringify({ ...createBaseFigure(), mode: 'spectrogram', yLeftScale: 'log', spectrogram: { ...f.spectrogram, freqScale: 'linear' } })));
  assert.equal(now.yLeftScale, 'log');
  assert.equal(now.spectrogram?.freqScale, 'linear');
  // A log time plot in Line mode is the visitor's own.
  const c3 = new Checker();
  assert.equal(checkFigure(c3, 'f', JSON.parse(JSON.stringify({ ...createBaseFigure(), mode: 'line', yLeftScale: 'log' }))).yLeftScale, 'log');
  const c4 = new Checker();
  checkFigure(c4, 'f', JSON.parse(JSON.stringify({ ...createBaseFigure(), spectrogram: { ...f.spectrogram, freqScale: 'cubic' } })));
  assert.equal(c4.count, 1, 'a bad scale is repaired');
});

test('F1: entering and leaving Spectrogram mode drops the left Y zoom in one undo entry', () => {
  const fig = createFigureState({ traces: [], figure: createBaseFigure({ mode: 'line' }), cursors: { enabled: false, a: 0, b: 1 } }, 'f1');
  let s = createSession(fig);
  s = reduceSession(s, { type: 'edit', label: { key: 'zoom' }, change: { yLeftLim: [0, 5] } } as never);
  assert.deepEqual(figureForRender(activeFigure(s)).yLeftLim, [0, 5]);
  const past = activeFigure(s).history.past.length;
  s = reduceSession(s, { type: 'edit', label: { key: 'mode' }, change: { mode: 'spectrogram' } } as never);
  assert.equal(activeFigure(s).history.past.length, past + 1, 'one undo entry');
  assert.equal(figureForRender(activeFigure(s)).yLeftLim, null, 'no volt zoom on the frequency axis');
  s = reduceSession(s, { type: 'edit', label: { key: 'zoom' }, change: { yLeftLim: [100, 2000] } } as never);
  s = reduceSession(s, { type: 'edit', label: { key: 'mode' }, change: { mode: 'line' } } as never);
  assert.equal(figureForRender(activeFigure(s)).yLeftLim, null, 'no frequency zoom on the time plot');
  s = reduceSession(s, { type: 'edit', label: { key: 'zoom' }, change: { yLeftLim: [0, 1] } } as never);
  s = reduceSession(s, { type: 'edit', label: { key: 'mode' }, change: { mode: 'step' } } as never);
  assert.deepEqual(figureForRender(activeFigure(s)).yLeftLim, [0, 1], 'other mode changes keep the zoom');
  s = reduceSession(s, { type: 'undo' } as never);
  assert.equal(activeFigure(s).history.present.figure.mode, 'line');
});

test('F1: entering Spectrogram mode writes the frequency scale down, so a log time plot is never read as a pre-F1 save', () => {
  const fig = createFigureState({ traces: [], figure: createBaseFigure({ mode: 'line', yLeftScale: 'log' }), cursors: { enabled: false, a: 0, b: 1 } }, 'f1');
  let s = createSession(fig);
  s = reduceSession(s, { type: 'edit', label: { key: 'mode' }, change: { mode: 'spectrogram' } } as never);
  const f = activeFigure(s).history.present.figure;
  assert.equal(f.spectrogram?.freqScale, 'linear');
  assert.equal(f.yLeftScale, 'log', 'the time plot keeps its own log');
  const c = new Checker();
  const again = checkFigure(c, 'f', JSON.parse(JSON.stringify(f)));
  assert.equal(again.yLeftScale, 'log');
  assert.equal(again.spectrogram?.freqScale, 'linear', 'saved and opened again: as it was');
});
