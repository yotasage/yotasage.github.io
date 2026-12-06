// npm run ui, areas "import" and "importnb" (X4, ux.md §5, D24, D29): messy files and the defaults they open with.
// gen-csv-messy: the error card (line 1042, column 3, the "Skip lines" fix), the fix loads it, the skipped-line note,
// and it opens in clock time (F44) with a lane per unit. A Norwegian-Excel file made here (dd.mm.yyyy timestamps with
// decimal-comma fractions, three junk lines): the card names the first junk line and column with the fix, the fix
// loads it, the note counts three skipped lines, V and A on the left and right axis, clock time. An ngspice AC file:
// Bode lanes (magnitude over phase, log X). Two files with the same channel names: traces named by file (F49).
// "importnb": the Norwegian-Excel file's card, fix and note in Norwegian.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, REAL, expect, skip, section } from './lib.mjs';
import { applyFix, closeArea, openArea, openFiles, readState, traceListText, waitFor } from './ui-lib.mjs';

const MESSY = join(OUT, 'gen-csv-messy.csv');
const AC = join(REAL, 'ngspice_ac_ascii.raw');
const NPZ = [join(REAL, 'py_savez.npz'), join(REAL, 'py_savez_compressed.npz')];
const JUNK = [20, 30, 40];

/** A CSV as Norwegian Excel saves it: BOM, semicolons, CRLF, `dd.mm.yyyy hh:mm:ss,fff`, decimal commas; junk lines. */
function excelNo() {
  const lines = ['﻿Tidspunkt;Spenning (V);Strøm (A)'];
  for (let i = 0; lines.length < 61; i++) {
    const ms = i * 40;
    const stamp = `04.12.2026 10:00:${String(Math.floor(ms / 1000)).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
    // Excel's error value in every value cell (a line starting with `#` would be a comment line).
    if (JUNK.includes(lines.length + 1)) lines.push(`${stamp};#I/T;#I/T`);
    else lines.push(`${stamp};${(Math.sin(i / 5) * 2).toFixed(4).replace('.', ',')};${(0.1 + i / 1000).toFixed(4).replace('.', ',')}`);
  }
  return { name: 'excel-no.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\r\n') + '\r\n') };
}
const ORIGIN = new Date(2026, 11, 4, 10, 0, 0, 0).getTime() / 1000;

const card = (page) => page.evaluate(() => {
  const c = document.querySelector('[data-testid=plotter-load-error]');
  return c ? { where: c.querySelector('[data-testid=plotter-load-where]')?.textContent ?? '', text: c.textContent ?? '', fixes: [...c.querySelectorAll('[data-fix]')].map((b) => ({ id: b.dataset.fix, label: b.textContent })) } : null;
});
const noteText = (page) => page.evaluate(() => document.querySelector('[data-testid=plotter-load-note]')?.textContent ?? '');

/** The autosaved state once it shows the opened data (`pred`). */
async function stateWhen(page, pred) {
  const s = await waitFor(page, async () => {
    const st = await readState(page);
    return st && pred(st) ? st : null;
  }, 8000, 200);
  return s ?? (await readState(page));
}

const lanesOf = (st) => {
  const shown = (st?.traces ?? []).filter((t) => t.visible);
  const by = new Map();
  for (const t of shown) {
    const k = `${st.figure.subplotMode === 'stacked' ? t.subplot : 0}${t.yAxis === 'right' ? 'R' : 'L'}`;
    if (!by.has(k)) by.set(k, new Set());
    by.get(k).add(t.unit);
  }
  return [...by.entries()].sort().map(([k, u]) => `${k}[${[...u].join(',')}]`).join(' ');
};

async function messy(page) {
  if (!existsSync(MESSY)) { skip('import: gen-csv-messy', 'fixture missing: run npm run fixtures'); return; }
  const r = await openFiles(page, [MESSY], 30000);
  const c = await card(page);
  expect('gen-csv-messy: the card says line 1042, column 3, what was found and offers "Skip lines"', [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    c?.where === 'Line 1042, column 3' ? '' : `where "${c?.where}"`,
    /Found: #REF!/.test(c?.text ?? '') ? '' : 'no excerpt',
    /1 of the 5 columns|of the 5 columns/.test(c?.text ?? '') ? '' : `no expected column count: "${c?.text.slice(0, 160)}"`,
    c?.fixes.some((f) => f.id === 'skip-bad-lines' && /Skip lines that cannot be read/.test(f.label)) ? '' : 'no "Skip lines" fix',
  ], c ? `${c.where}; ${c.fixes.map((f) => f.label).join(', ')}` : '');
  if (!c?.fixes.some((f) => f.id === 'skip-bad-lines')) return;
  const f = await applyFix(page, 'skip-bad-lines', 30000);
  const n = await noteText(page);
  const st = await stateWhen(page, (s) => s.figure?.title === 'gen-csv-messy.csv');
  const lanes = lanesOf(st);
  expect('the fix loads gen-csv-messy: one skipped line said, clock time on X from 2026-12-04 10:00, a lane per unit (s, V, mA, °C)', [
    f.done?.ok ? '' : `not loaded: ${f.done?.error ?? 'timeout'}`,
    /1 line of gen-csv-messy\.csv could not be read and was skipped \(line 1042\)/.test(n) ? '' : `note "${n}"`,
    st?.figure?.xTimeOrigin === ORIGIN ? '' : `xTimeOrigin ${st?.figure?.xTimeOrigin}, want ${ORIGIN}`,
    lanes === '0L[s] 1L[V] 2L[mA] 3L[°C]' ? '' : `lanes ${lanes}`,
  ], `${n}; ${lanes}`);
}

async function excel(page, nb) {
  const r = await openFiles(page, [excelNo()], 20000);
  const c = await card(page);
  const where = nb ? 'Linje 20, kolonne 2' : 'Line 20, column 2';
  const fixLabel = nb ? /Hopp over linjer som ikke kan leses/ : /Skip lines that cannot be read/;
  const what = nb ? /«#I\/T» er ikke et tall/ : /“#I\/T” is not a number/;
  expect(`${nb ? 'nb: ' : ''}a Norwegian-Excel CSV with junk lines: the card names line 20, column 2, says what is wrong and offers the skip fix`, [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    c?.where === where ? '' : `where "${c?.where}"`,
    what.test(c?.text ?? '') ? '' : `card "${c?.text.slice(0, 160)}"`,
    c?.fixes.some((f) => f.id === 'skip-bad-lines' && fixLabel.test(f.label)) ? '' : `fixes ${c?.fixes.map((f) => f.label).join(', ')}`,
  ], c ? `${c.where}; ${c.text.slice(0, 120)}` : '');
  if (!c?.fixes.some((f) => f.id === 'skip-bad-lines')) return;
  const f = await applyFix(page, 'skip-bad-lines', 20000);
  const n = await noteText(page);
  const st = await stateWhen(page, (s) => s.figure?.title === 'excel-no.csv');
  const lanes = lanesOf(st);
  const skipped = nb ? /3 linjer i excel-no\.csv kunne ikke leses og ble hoppet over \(den første er linje 20\)/ : /3 lines of excel-no\.csv could not be read and were skipped \(the first is line 20\)/;
  expect(`${nb ? 'nb: ' : ''}the fix loads it: "3 lines … skipped" said, V left and A right, clock time on X`, [
    f.done?.ok ? '' : `not loaded: ${f.done?.error ?? 'timeout'}`,
    skipped.test(n) ? '' : `note "${n}"`,
    lanes === '0L[V] 0R[A]' ? '' : `lanes ${lanes}`,
    st?.figure?.xTimeOrigin === ORIGIN ? '' : `xTimeOrigin ${st?.figure?.xTimeOrigin}`,
  ], `${n}; ${lanes}`);
}

async function bode(page) {
  if (!existsSync(AC)) { skip('import: Bode lanes', 'fixture missing: run npm run real'); return; }
  const r = await openFiles(page, [AC], 20000);
  const st = await stateWhen(page, (s) => (s.traces ?? []).some((t) => t.unit === 'dB'));
  const lanes = lanesOf(st);
  expect('an AC sweep (ngspice) opens as Bode lanes: magnitude (dB) over phase (deg), log X, without a click', [
    r.done?.ok ? '' : `not loaded: ${r.done?.error}`,
    st?.figure?.subplotMode === 'stacked' ? '' : `subplotMode ${st?.figure?.subplotMode}`,
    lanes === '0L[dB] 1L[deg]' ? '' : `lanes ${lanes}`,
    st?.figure?.xScale === 'log' ? '' : `xScale ${st?.figure?.xScale}`,
  ], lanes);
}

async function names(page) {
  if (!NPZ.every(existsSync)) { skip('import: F49', 'fixture missing: run npm run real'); return; }
  const r = await openFiles(page, NPZ, 20000);
  const list = await traceListText(page);
  const want = ['v (py_savez)', 'v (py_savez_compressed)', 'i (py_savez)', 'i (py_savez_compressed)'];
  expect('F49: two files with the same channel names: the trace list names each trace by its file', [
    r.done?.ok ? '' : `not loaded: ${r.done?.error}`,
    ...want.filter((w) => !list.includes(w)).map((w) => `missing "${w}"`),
  ], want.join(', '));
}

export async function runImport(browser, base) {
  section('import: error cards, fixes and smart defaults (X4)');
  for (const [name, fn] of [['import:messy', messy], ['import:excel', (p) => excel(p, false)], ['import:bode', bode], ['import:names', names]]) {
    const { context, page } = await openArea(browser, base, name);
    try {
      await fn(page);
    } finally {
      await closeArea(name, context, page);
    }
  }
}

export async function runImportNb(browser, base) {
  section('import: Norwegian (X4)');
  const prepare = (page) => page.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, 'importnb', { prepare });
  try {
    await excel(page, true);
  } finally {
    await closeArea('importnb', context, page);
  }
}
