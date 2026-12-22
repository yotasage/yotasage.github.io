// Step K27a (docs/inl-dnl/backlog-sweep.md; BL701, BL700, BL581, BL591, BL463): the words of % FS of the measured span in
// the Codes table's file heads and the Limits tile.
import assert from 'node:assert/strict';
import test from 'node:test';
import '../ui/i18nRegister/inl';
import '../ui/i18nRegister/inlLater';
import { translate } from '../ui/i18nCore';
import type { TFunc } from '../ui/i18n';
import { codesHead, codesText } from './export/tables';
import type { LinearityTable } from './linearityTypes';
import { summaryTiles } from '../../components/Inl/ResultTiles';
import type { ResultSource } from '../../components/Inl/resultSources';

const t: TFunc = (k, v) => translate('en', k, v);

// ---- BL701 ----

test('BL701: the Codes files and the Limits tile say % FS is of the measured span when no ideal line is used', () => {
  const head = codesHead(false, '95', 'pctfs', true);
  assert.deepEqual(head.filter((h) => h.includes('% FS')).map((h) => h.replace(' (% FS of the measured span)', '')), ['DNL', 'DNL U95', 'INL end-point', 'INL best fit', 'INL U95']);
  // Volts and LSB have no full scale in them; a typed or assumed full scale keeps the plain unit.
  assert.deepEqual(codesHead(false, '95', 'v', true), codesHead(false, '95', 'v'));
  assert.deepEqual(codesHead(false, '95', 'lsb', true), codesHead(false, '95'));
  assert.ok(codesHead(true, '95', 'pctfs').includes('DNL (% FS)'));
  assert.match(codesText([], false, 'u', ',', 'pctfs', undefined, true), /,DNL \(% FS of the measured span\),/);

  const line = { kind: 'terminal', lsb: 0.1, offsetV: 0, dnl: [0], dnlU: [0.01], dnlK: [2], inl: [0, 0], inlU: [0.01, 0.01], inlK: [2, 2], maxDnl: null, maxInl: null, rmsDnl: 0 };
  const table = (from: string) => ({ levels: [{ code: 0, value: 0 }, { code: 1, value: 0.1 }], steps: [{ code: 1, prevCode: 0 }], chosen: line, terminal: line, best: null, ideal: null, fullScaleV: 0.2, fullScaleFrom: from, monotonic: 'monotonic', nonMonotonicAt: [] }) as unknown as LinearityTable;
  const title = (from: string, unit?: 'pctfs') => summaryTiles(t, { id: 'a', log: 'a', name: 'A', table: table(from), lin: null, runsUsed: null, readings: 2 } as unknown as ResultSource, '95', null, { inl: 0.5, dnl: null, ...(unit ? { inlForm: { unit } } : {}) }).find((q) => q.k === 'limits')!.title!;
  const words = t('inl.unit.pctSpan');
  assert.ok(title('measured', 'pctfs').endsWith(words), title('measured', 'pctfs'));
  assert.ok(!title('typed', 'pctfs').includes(words));
  assert.ok(!title('measured').includes(words), 'a limit in LSB does not depend on the span');
});
