// K13c (BL454, BL431): the chart menu's values, trace, keys and place; the legend's keys.
import assert from 'node:assert/strict';
import test from 'node:test';
import { isMenuKey, keyMenuPoint, legendStep, menuNumber, menuPlace, menuStep, menuTrace, panelValueAt } from './chartMenu';
import type { ChartPanel, ChartTrace } from './frame';

const panel = (o: Partial<ChartPanel> = {}): ChartPanel => ({ id: 'main', x: 50, y: 10, w: 200, h: 100, x0: 0, x1: 100, y0: -1, y1: 1, xLog: false, yLog: false, ...o });
const trace = (id: string, p = 'main'): ChartTrace => ({ id, label: id.toUpperCase(), kind: 'line', colour: '#000', panel: p });

test('panelValueAt: linear and log axes, y up', () => {
  const p = panel();
  assert.deepEqual(panelValueAt(p, 50, 110), { x: 0, y: -1 });
  assert.deepEqual(panelValueAt(p, 250, 10), { x: 100, y: 1 });
  assert.deepEqual(panelValueAt(p, 150, 60), { x: 50, y: 0 });
  const lg = panelValueAt(panel({ x0: 1, x1: 1000, xLog: true, y0: 0.01, y1: 1, yLog: true }), 150, 60)!;
  assert.ok(Math.abs(lg.x - Math.sqrt(1000)) < 1e-9 && Math.abs(lg.y - 0.1) < 1e-12, JSON.stringify(lg));
  // A log axis with a domain that cannot be one is read as linear.
  assert.equal(panelValueAt(panel({ x0: -1, x1: 1, xLog: true }), 150, 60)!.x, 0);
  assert.equal(panelValueAt(panel({ w: 0 }), 50, 50), null);
});

test('menuNumber: four significant digits (whole from 1000), exponents beyond 1e±5, a real minus', () => {
  assert.equal(menuNumber(0), '0');
  assert.equal(menuNumber(123.456), '123.5');
  assert.equal(menuNumber(-0.31), '−0.31');
  assert.equal(menuNumber(2), '2');
  assert.equal(menuNumber(52960.4), '52960');
  assert.equal(menuNumber(1234.56), '1235');
  assert.equal(menuNumber(0.000123456), '0.0001235');
  assert.equal(menuNumber(1.5e6), '1.5e6');
  assert.equal(menuNumber(-2.25e-6), '−2.25e−6');
  assert.equal(menuNumber(Number.NaN), '–');
});

test('menuTrace: the legend entry first, else the panel\'s first shown trace, else the first shown', () => {
  const ts = [trace('band'), trace('inl'), trace('dnl', 'low')];
  const none = () => false;
  assert.equal(menuTrace(ts, none, 'main', 'inl')?.id, 'inl');
  assert.equal(menuTrace(ts, none, 'low', null)?.id, 'dnl');
  assert.equal(menuTrace(ts, (id) => id === 'band', 'main', null)?.id, 'inl');
  assert.equal(menuTrace(ts, none, null, null)?.id, 'band');
  // A hidden trace from its legend entry (to show it again).
  assert.equal(menuTrace(ts, (id) => id === 'band', 'main', 'band')?.id, 'band');
  assert.equal(menuTrace(ts, () => true, 'main', null), null);
  assert.equal(menuTrace([], none, 'main', 'gone'), null);
});

test('isMenuKey: Shift+F10 and the Menu key, not with Ctrl, Alt or ⌘', () => {
  assert.equal(isMenuKey({ key: 'F10', shiftKey: true }), true);
  assert.equal(isMenuKey({ key: 'ContextMenu', shiftKey: false }), true);
  assert.equal(isMenuKey({ key: 'F10', shiftKey: false }), false);
  assert.equal(isMenuKey({ key: 'F10', shiftKey: true, ctrlKey: true }), false);
  assert.equal(isMenuKey({ key: 'ContextMenu', shiftKey: false, altKey: true }), false);
});

test('menuStep: ↓ ↑ wrap around and skip disabled items, Home and End', () => {
  const on = [true, false, true, true, false];
  assert.equal(menuStep(-1, 'ArrowDown', on), 0);
  assert.equal(menuStep(0, 'ArrowDown', on), 2);
  assert.equal(menuStep(3, 'ArrowDown', on), 0);
  assert.equal(menuStep(0, 'ArrowUp', on), 3);
  assert.equal(menuStep(2, 'Home', on), 0);
  assert.equal(menuStep(0, 'End', on), 3);
  assert.equal(menuStep(0, 'Enter', on), null);
  assert.equal(menuStep(0, 'ArrowDown', [false, false]), null);
});

test('legendStep: ↓ → next, ↑ ← back, no wrap, Home and End', () => {
  assert.equal(legendStep(0, 'ArrowDown', 3), 1);
  assert.equal(legendStep(0, 'ArrowRight', 3), 1);
  assert.equal(legendStep(2, 'ArrowDown', 3), 2);
  assert.equal(legendStep(0, 'ArrowUp', 3), 0);
  assert.equal(legendStep(2, 'ArrowLeft', 3), 1);
  assert.equal(legendStep(1, 'Home', 3), 0);
  assert.equal(legendStep(0, 'End', 3), 2);
  assert.equal(legendStep(0, ' ', 3), null);
  assert.equal(legendStep(0, 'ArrowDown', 0), null);
});

test('keyMenuPoint: the centre of the panel last under the pointer, else the first usable one', () => {
  const ps = [panel({ id: 'gone', w: 0 }), panel(), panel({ id: 'low', y: 120, h: 40 })];
  assert.deepEqual(keyMenuPoint(ps, 'low'), { px: 150, py: 140, panel: 'low' });
  assert.deepEqual(keyMenuPoint(ps, null), { px: 150, py: 60, panel: 'main' });
  assert.equal(keyMenuPoint([panel({ h: 0 })], null), null);
});

test('menuPlace: at the point, kept inside the window', () => {
  assert.deepEqual(menuPlace(100, 100, 200, 150, 1440, 900), { left: 100, top: 100 });
  assert.deepEqual(menuPlace(1400, 880, 200, 150, 1440, 900), { left: 1232, top: 742 });
  assert.deepEqual(menuPlace(2, 2, 200, 150, 390, 844), { left: 8, top: 8 });
  // Wider than the window: from its left edge.
  assert.deepEqual(menuPlace(100, 100, 500, 150, 390, 844), { left: 8, top: 100 });
});
