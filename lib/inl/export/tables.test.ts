import assert from 'node:assert/strict';
import test from 'node:test';
import { ownerPairSpec, synthPair } from '../synth';
import { InlCore } from '../worker/core';
import { parseWaveformText } from '../../waveforms/loaders';
import { pairRecords } from '../linearity';
import { cell, codeRows, codesText, levelsOverTimeText, pairColumn, runsText, safeFileName, timeCell, visitColumn, visitsText, type LogTables } from './tables';

/** The owner-like pair analysed by the core (small), as the tables read it. */
async function analysed() {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  const files = [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
  const core = new InlCore({ budgetMs: Infinity });
  const logs = await core.open(files);
  const [a, b] = logs.logs;
  const r = await core.analyse({ v: 1, pairs: [{ p: a.id, n: b.id }] });
  const pa = r.pairs[0];
  const clock = pa.pair.value!.clock;
  const tables: LogTables[] = r.logs.map((la) => {
    const info = logs.logs.find((l) => l.id === la.log)!;
    const isN = la.log === b.id;
    return {
      name: info.name, steps: la.steps.value!, levels: la.levels.value!, lin: la.linearity.value!.linearity, timed: info.startMs !== null,
      clock: isN ? clock : null, firstMs: info.startMs ?? 0, clockOf: isN ? a.name : null,
    };
  });
  return { r, pa, tables, a, b };
}

const lines = (s: string) => s.replace(/\r\n$/, '').split('\r\n');

test('tables: codes, visits and runs at full precision with a header of units, counts as the core has them', async () => {
  const { r, tables } = await analysed();
  const lin = r.logs[0].linearity.value!.linearity;
  const rows = codeRows(lin.table, new Map(lin.spread.map((q) => [q.code, q])), '95', { inl: null, dnl: 0.01 });
  const csv = codesText(rows, false, '95', ',');
  const ls = lines(csv);
  assert.equal(ls.length, lin.table.levels.length + 1, 'a header and one line per code');
  assert.match(ls[0], /^Code,Level \(V\),Level U95 \(V\),DNL \(LSB\)/);
  assert.match(ls[0], /Limits/);
  const dnlCol = ls[0].split(',').indexOf('DNL (LSB)');
  const maxCsv = Math.max(...ls.slice(1).map((l) => Math.abs(Number(l.split(',')[dnlCol]) || 0)));
  const ch = lin.table.chosen!;
  assert.equal(maxCsv, Math.max(...Array.from(ch.dnl, Math.abs)), 'the largest |DNL| exactly, not rounded');
  assert.ok(ls.slice(1).some((l) => /fail DNL/.test(l)), 'a 0.01 LSB DNL limit fails somewhere');
  const tsv = codesText(rows, false, 'u', '\t');
  assert.match(lines(tsv)[0], /^Code\tLevel \(V\)\tLevel u \(V\)/);
  // L13c (D25): the ideal INL column says when its line was assumed from the data.
  assert.match(lines(codesText(rows, 'assumed', '95', ','))[0], /,INL ideal assumed from the data \(LSB\),/);
  assert.match(lines(codesText(rows, true, '95', ','))[0], /,INL ideal \(LSB\),/);

  const visits = lines(visitsText(tables, ','));
  const nVisits = tables.reduce((s, g) => s + g.steps.visits.length, 0);
  assert.equal(visits.length, nVisits + 1, 'one line per visit of every log');
  assert.match(visits[0], /Start \(ISO 8601, UTC, own clock\).*reference clock.*,Clock,.*,Role,In runs$/);
  const runCol = visits.slice(1).map((l) => l.split(',')).filter((c) => c[2] !== '');
  assert.ok(runCol.length > 0 && runCol.every((c) => c[c.length - 1].split(' ').includes(c[2])), 'K18: every visit in a run lists that run under In runs');
  const nRow = visits.find((l) => l.startsWith(`${tables[1].name},1,`))!;
  assert.match(nRow, /onto .*'s: offset -?[\d.e+-]+ ms/, "N's clock in words");
  const cells = nRow.split(',');
  assert.ok(Date.parse(cells[4]) > 1e12 && /Z$/.test(cells[4]), 'ISO 8601 in UTC');
  const off = Date.parse(cells[6]) - Date.parse(cells[4]);
  assert.ok(Math.abs(off - tables[1].clock!.offsetMs) < 5, `the reference clock adds the offset (${off} ms vs ${tables[1].clock!.offsetMs})`);

  const runs = lines(runsText(tables, ','));
  assert.equal(runs.length, tables.reduce((s, g) => s + g.levels.runs.length, 0) + 1, 'one line per run');
  assert.match(runs[1], /^[^,]+,1,(yes|no),(up|down),/);
});

test('K18 (BL280): the visits CSV carries the pair\'s matched visits as the analyser\'s matched differential uses them', async () => {
  const { pa, tables } = await analysed();
  const pLevels = tables[0].levels;
  const text = visitsText(tables, ',', [{ name: 'A − B', pairs: pa.pair.value!.pairs, pLevels, timed: tables[0].timed }]);
  const rows = lines(text).map((l) => l.split(','));
  const head = (lines(text)[0].match(/"[^"]*"|[^,]+/g) ?? []).map((h) => h.replace(/"/g, ''));
  const at = (h: string) => head.indexOf(h);
  const mine = rows.filter((c) => c[0] === 'A − B');
  assert.equal(mine.length, pa.pair.value!.pairs.length, 'one row per paired visit');
  const recs = pairRecords(pa.pair.value!, pLevels, 'diff');
  const matched = mine.filter((c) => c[at('Role')] === 'matched');
  assert.equal(matched.length, recs.length, 'the matched rows are the records of the matched differential');
  for (const [i, r] of recs.entries()) {
    const c = matched[i];
    assert.deepEqual([+c[at('Code')], +c[at('Readings used')], +c[at('Mean (V)')], +c[at('u (V)')], c[at('Run')]], [r.code, r.n, r.mean, r.se, r.run >= 0 ? String(r.run + 1) : '']);
  }
});

test('tables: the levels over time open in the plotter as clock time, one column per log and the differential', async () => {
  const { pa, tables } = await analysed();
  const cols = [...tables.map(visitColumn), pairColumn('A − B', pa.pair.value!.pairs)];
  const { text, rows } = levelsOverTimeText(cols, true);
  const ds = parseWaveformText(text, 'levels.csv');
  assert.equal(ds.x.length, rows, 'every row read');
  assert.equal(ds.channels.length, 3);
  assert.equal(ds.channels[2].name.replace(/\s*\(V\)$/, '').replace(/\s*\[.*\]$/, ''), 'A − B');
  assert.ok(ds.timeOrigin !== undefined && Math.abs(ds.timeOrigin * 1000 - Date.parse(lines(text)[1].split(',')[0])) < 1, 'the first time is the clock origin');
  const finite = (a: ArrayLike<number>) => Array.from(a).filter(Number.isFinite).length;
  assert.ok(finite(ds.channels[0].values) >= 2 * cols[0].spans.length - 2, 'each visit of A at its start and end');
  // Without clock times: seconds.
  assert.equal(timeCell(1500, false), '1.5');
});

test('tables: cells are quoted and defused, file names made safe', () => {
  assert.equal(cell('=HYPERLINK("x")', ','), `"'=HYPERLINK(""x"")"`);
  assert.equal(cell('-0.25', ','), '-0.25');
  assert.equal(cell('a,b', ','), '"a,b"');
  assert.equal(cell('a,b', '\t'), 'a,b');
  assert.equal(safeFileName('A − B_codes', 'csv'), 'A_B_codes.csv');
  assert.equal(safeFileName('../../etc/passwd', 'csv'), 'etc_passwd.csv');
  assert.equal(safeFileName('CON', 'png'), 'inl_CON.png');
  assert.equal(safeFileName('', 'pdf'), 'inl.pdf');
  assert.equal(safeFileName('Ø'.repeat(200), 'svg').length, 84);
});
