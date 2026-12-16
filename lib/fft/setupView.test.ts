// FFT U1c-2a: the Data & Setup sections' collapsed state (ys.fft.setup.v1), read with every entry checked.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { SETUP_SECTIONS, SETUP_VIEW_KEY, isSetupSectionId, parseSetupView, serializeSetupView, toggleSetupSection } from './setupView';

describe('FFT setup sections', () => {
  it('has the sections of design.md §3 in order and its own key', () => {
    assert.deepEqual([...SETUP_SECTIONS], ['datasets', 'signal', 'record', 'estimator', 'window', 'band', 'conventions']);
    assert.equal(SETUP_VIEW_KEY, 'ys.fft.setup.v1');
    assert.equal(isSetupSectionId('window'), true);
    assert.equal(isSetupSectionId('appearance'), false);
    assert.equal(isSetupSectionId(3), false);
  });

  it('reads a damaged or foreign value as every section open', () => {
    for (const raw of [null, '', 'null', '[]', '{', '"x"', '{"collapsed":"window"}', '{"collapsed":{}}', 'x'.repeat(5000)]) {
      assert.deepEqual(parseSetupView(raw), []);
    }
  });

  it('keeps only known ids, once each, and round-trips in the fixed order', () => {
    assert.deepEqual(parseSetupView('{"collapsed":["window","bogus",7,"window","datasets"]}'), ['window', 'datasets']);
    assert.equal(serializeSetupView(['window', 'datasets']), '{"collapsed":["datasets","window"]}');
    assert.deepEqual(parseSetupView(serializeSetupView(['conventions', 'record'])), ['record', 'conventions']);
  });

  it('toggles one section', () => {
    assert.deepEqual(toggleSetupSection([], 'band'), ['band']);
    assert.deepEqual(toggleSetupSection(['window'], 'datasets'), ['datasets', 'window']);
    assert.deepEqual(toggleSetupSection(['datasets', 'window'], 'window'), ['datasets']);
  });
});
