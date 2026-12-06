// Step U1b of docs/plotter/milestones-2.md: the studio shell's stored layout (lib/plotter/shellLayout.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_LAYOUT, LAYOUT_LIMITS, parseLayout, serializeLayout, sheetAfterSwipe, shellModeFor, sizeAfterKey } from './shellLayout';

test('a missing, broken or foreign entry gives the default layout', () => {
  for (const raw of [null, undefined, '', 'not json', '[1,2]', '42', 'null', '"text"', '{}', 'x'.repeat(5000)]) {
    assert.deepEqual(parseLayout(raw), { ...DEFAULT_LAYOUT }, String(raw).slice(0, 20));
  }
});

test('a stored layout survives the round trip', () => {
  const l = { left: 300, right: 360, dock: 0.42, leftOpen: false, rightOpen: true, dockOpen: true };
  assert.deepEqual(parseLayout(serializeLayout(l)), l);
});

test('each bad field is ignored on its own; good fields are kept', () => {
  const l = parseLayout(JSON.stringify({ left: 9999, right: 320, dock: 'big', leftOpen: 'yes', rightOpen: true, dockOpen: 1 }));
  assert.equal(l.left, DEFAULT_LAYOUT.left);
  assert.equal(l.right, 320);
  assert.equal(l.dock, DEFAULT_LAYOUT.dock);
  assert.equal(l.leftOpen, DEFAULT_LAYOUT.leftOpen);
  assert.equal(l.rightOpen, true);
  assert.equal(l.dockOpen, DEFAULT_LAYOUT.dockOpen);
  for (const bad of [-1, 0, 100, 239.9, 360.1, Infinity, NaN]) assert.equal(parseLayout(JSON.stringify({ left: bad })).left, DEFAULT_LAYOUT.left, String(bad));
  assert.equal(parseLayout('{"dock":0.6}').dock, DEFAULT_LAYOUT.dock);
  assert.equal(parseLayout('{"dock":0.5}').dock, 0.5);
});

test('the breakpoints of design.md §3', () => {
  assert.equal(shellModeFor(1440), 'wide');
  assert.equal(shellModeFor(1280), 'wide');
  assert.equal(shellModeFor(1279), 'medium');
  assert.equal(shellModeFor(1024), 'medium');
  assert.equal(shellModeFor(1023), 'narrow');
  assert.equal(shellModeFor(768), 'narrow');
  assert.equal(shellModeFor(767), 'phone');
  assert.equal(shellModeFor(390), 'phone');
});

test('splitter keys step, clamp and go to the limits', () => {
  assert.equal(sizeAfterKey('left', 248, 'ArrowRight', false, 'ArrowRight'), 264);
  assert.equal(sizeAfterKey('left', 248, 'ArrowLeft', false, 'ArrowRight'), 240);
  assert.equal(sizeAfterKey('right', 300, 'ArrowLeft', true, 'ArrowLeft'), 364);
  assert.equal(sizeAfterKey('right', 390, 'ArrowLeft', true, 'ArrowLeft'), LAYOUT_LIMITS.right.max);
  assert.equal(sizeAfterKey('dock', 0.3, 'ArrowUp', false, 'ArrowUp'), 0.32);
  assert.equal(sizeAfterKey('dock', 0.3, 'Home', false, 'ArrowUp'), LAYOUT_LIMITS.dock.min);
  assert.equal(sizeAfterKey('dock', 0.3, 'End', false, 'ArrowUp'), LAYOUT_LIMITS.dock.max);
  assert.equal(sizeAfterKey('left', 248, 'ArrowUp', false, 'ArrowRight'), null);
  assert.equal(sizeAfterKey('left', 248, 'Enter', false, 'ArrowRight'), null);
});

test('a swipe on a phone sheet grows, shrinks or closes it only past the threshold (U5a)', () => {
  assert.equal(sheetAfterSwipe('half', -60, 400), 'full');
  assert.equal(sheetAfterSwipe('full', -200, 700), 'full');
  assert.equal(sheetAfterSwipe('full', 80, 700), 'half');
  assert.equal(sheetAfterSwipe('full', 500, 700), 'closed');
  assert.equal(sheetAfterSwipe('half', 60, 400), 'closed');
  for (const dy of [0, 10, -20, 47, -47]) {
    assert.equal(sheetAfterSwipe('half', dy, 400), 'half');
    assert.equal(sheetAfterSwipe('full', dy, 700), 'full');
  }
  assert.equal(sheetAfterSwipe('half', Number.NaN, 400), 'half');
  assert.equal(shellModeFor(390), 'phone');
  assert.equal(shellModeFor(767), 'phone');
  assert.equal(shellModeFor(768), 'narrow');
});
