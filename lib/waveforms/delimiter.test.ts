// BL300: the delimiter detection shared by every delimited reader (`detectDelimiter`, lib/waveforms/loaders.ts).
// Space-separated numbers with decimal commas ("0 1,5") were taken for comma-separated text: X became NaN and the
// value the digits after the comma, with no warning. The table below is the contract: what turns to spaces with a
// decimal comma, and everything that must be detected as before (the opposite mistake would break real CSV files).
import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectDelimitedText, parseDelimitedWithMapping } from '../plotter/csvMapper';
import { detectDelimiter, parseDelimitedText } from './loaders';
import { byteSource, streamWaveform } from './stream';

type Sep = '\t' | ';' | ',' | 'ws';
type Case = [name: string, text: string, sep: Sep, decimalComma: boolean];

/** Spaces with decimal commas: the new reading. */
const SPACED: Case[] = [
  ['two columns', '0 1,5\n1 2,5\n2 3,5', 'ws', true],
  ['two lines only', '0 1,5\n1 2,5', 'ws', true],
  ['the staircase of the INL & DNL analyser', '0 1,50\n1 1,50\n2 1,50', 'ws', true],
  ['a header line', 't v\n0 1,5\n1 2,5', 'ws', true],
  ['a header line with units', 'Time[s] Voltage[V]\n0 1,5\n1 2,5', 'ws', true],
  ['a header and one data line', 'x y\n0 1,5', 'ws', true],
  ['commas in every field', '0,5 1,5\n1,5 2,5', 'ws', true],
  ['negative numbers and signs', '-1 -1,5\n+2 +2,5\n3 -0,25', 'ws', true],
  ['exponents', '0 1,5e-3\n1 2,5E+3\n2 -3,5e2', 'ws', true],
  ['whole numbers with an exponent beside them', '1e-3 1,5\n2e-3 2,5', 'ws', true],
  ['three columns', '0 1,5 2,25\n1 2,5 3,25', 'ws', true],
  ['several spaces, and spaces at both ends', '   0    1,5  \n   1    2,5  ', 'ws', true],
  ['a comma in a few lines only', '0 1\n1 1,5\n2 2\n3 3\n4 4', 'ws', true],
  ['a comma in the first column only', '0,5 1\n1,5 2\n2,5 3', 'ws', true],
  ['tabs in some lines, spaces in others', '0 1,5\n1\t2,5\n2 3,5\n3 4,5', 'ws', true],
];

/** Detected as before. */
const UNCHANGED: Case[] = [
  // Comma-separated.
  ['whole numbers', '1,2,3\n4,5,6', ',', false],
  ['whole numbers with spaces after the commas', '1, 2, 3\n4, 5, 6', ',', false],
  ['whole numbers with spaces before the commas', '1 ,2 ,3\n4 ,5 ,6', ',', false],
  ['spaces on both sides of the commas', '1 , 2\n3 , 4', ',', false],
  ['two columns with a space', '0, 1\n1, 2', ',', false],
  ['points as decimal marks', '1.5,2.5\n3.5,4.5', ',', false],
  ['points and spaces', '1.5, 2.5\n3.5, 4.5', ',', false],
  ['a header line', 't,v\n0,1\n1,2', ',', false],
  ['a header line with spaces in the names', 'time s,voltage V\n0,1\n1,2', ',', false],
  ['a header line with spaces after the commas', 'time, voltage\n0, 1\n1, 2', ',', false],
  ['negative numbers', '-1,-2\n-3,-4', ',', false],
  ['exponents', '1e-3,2e-3\n3e-3,4e-3', ',', false],
  ['exponents with spaces', '1e-3, 2e-3\n3e-3, 4e-3', ',', false],
  ['a trailing comma', '1 2,\n3 4,', ',', false],
  ['a leading comma', ',5 1\n,7 2', ',', false],
  ['quoted thousands separators', '"1,000","2,000"\n"3,000","4,000"', ',', false],
  ['thousands separators with points', '1,234.5 2,345.6\n3,456.7 4,567.8', ',', false],
  ['two commas in a number', '1,000,000 2,5\n3,000,000 4,5', ',', false],
  ['spaces as thousands separators', '1 000,2 000\n3 000,4 000', ',', false],
  ['padded whole numbers', '001 1,5\n002 2,5', ',', false],
  ['a name with a space and a number', 'run 1,5\nrun 2,7', ',', false],
  ['a unit after the value', '1,5 V\n2,5 V', ',', false],
  ['a date and time before the value', '2026-12-01 12:00:00,5\n2026-12-01 12:00:01,7', ',', false],
  ['a header line with a comma over spaced numbers', 'a,b\n0 1,5\n1 2,5', ',', false],
  // One column: "1,5" alone is two whole numbers as before (it cannot be told from a decimal comma).
  ['one column of pairs', '1,5\n2,5\n3,5', ',', false],
  ['one column of pairs with a sign', '-1,5\n-2,5', ',', false],
  ['one column', '1\n2\n3', 'ws', false],
  ['one column with points', '1.5\n2.5\n3.5', 'ws', false],
  // Mixed lines.
  ['a comma-separated line among spaced ones', '0 1,5\n1, 2\n2 3,5', ',', false],
  ['a line of words among spaced ones', '0 1,5\nabc def\n1 2,5', 'ws', false],
  ['a one-number line among spaced ones', '0 1,5\n1,5\n2 3,5', ',', false],
  ['a point in one field, commas in every line', '0.5 1,5\n1.5 2,5', ',', false],
  ['a point in one line', '0 1,5\n1 2.5\n2 3\n3 4', 'ws', false],
  ['a first line of numbers with a point', '0 1.5\n1 2,5\n2 3,5', 'ws', false],
  ['a first line with an exponent and a point', '1.5e3 2\n1 2,5\n2 3,5', 'ws', false],
  // Spaces with points, or no decimal mark.
  ['spaces and points', '0 1.5\n1 2.5', 'ws', false],
  ['spaces and whole numbers', '0 1\n1 2', 'ws', false],
  ['spaces, a header and points', 't v\n0 1.5\n1 2.5', 'ws', false],
  // Tabs.
  ['tabs', '0\t1.5\n1\t2.5', '\t', false],
  ['tabs with decimal commas', '0\t1,5\n1\t2,5', '\t', true],
  ['tabs with spaces and decimal commas', '0 \t1,5\n1 \t2,5', '\t', true],
  ['tabs with a header', 't\tv\n0\t1\n1\t2', '\t', false],
  // Semicolons.
  ['semicolons', '0;1.5\n1;2.5', ';', false],
  ['semicolons with decimal commas', '0;1,5\n1;2,5', ';', true],
  ['semicolons with spaces and decimal commas', '0; 1,5\n1; 2,5', ';', true],
  ['semicolons with spaced thousands and decimal commas', '1 000,5;2 000,5\n3 000,5;4 000,5', ';', true],
  ['semicolons with a header', 't;v\n0;1,5\n1;2,5', ';', true],
];

test('detectDelimiter: spaces with decimal commas', () => {
  let checked = 0;
  for (const [name, text, sep, decimalComma] of SPACED) {
    assert.deepEqual(detectDelimiter(text.split('\n')), { sep, decimalComma }, name);
    checked++;
  }
  assert.equal(checked, 15);
});

test('detectDelimiter: everything else as before', () => {
  let checked = 0;
  for (const [name, text, sep, decimalComma] of UNCHANGED) {
    assert.deepEqual(detectDelimiter(text.split('\n')), { sep, decimalComma }, name);
    checked++;
  }
  assert.equal(checked, 47);
});

test('detectDelimiter: only the first lines count, and twelve spaced lines are enough', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => `${i} ${i},5`);
  assert.deepEqual(detectDelimiter(twelve), { sep: 'ws', decimalComma: true });
  assert.deepEqual(detectDelimiter(['only 1,5']), { sep: ',', decimalComma: false });
  assert.deepEqual(detectDelimiter(['a b', 'c d']), { sep: 'ws', decimalComma: false });
});

interface Read {
  x: number[];
  channels: number[][];
  names: string[];
}

function whole(text: string): Read {
  const ds = parseDelimitedText(text, 'a.txt');
  return { x: Array.from(ds.x), channels: ds.channels.map((c) => Array.from(c.values)), names: ds.channels.map((c) => c.name) };
}

async function streamed(text: string): Promise<Read> {
  const { ds } = await streamWaveform(byteSource(new TextEncoder().encode(text)), 'a.txt', { precision: 'f64', badLines: 'error' });
  return { x: Array.from(ds.x), channels: ds.channels.map((c) => Array.from(c.values)), names: ds.channels.map((c) => c.name) };
}

/** Both readers of delimited text: the whole-text one and the streaming one. */
async function both(text: string): Promise<Read> {
  const a = whole(text);
  const b = await streamed(text);
  assert.deepEqual(b, a, 'the streaming reader equals the whole-text reader');
  return a;
}

test('a space-separated staircase with decimal commas reads as 40 readings of 1.5, not 39 of 50', async () => {
  const text = Array.from({ length: 40 }, (_, i) => `${i} 1,50`).join('\r\n') + '\r\n';
  const r = await both(text);
  assert.deepEqual(r.x, Array.from({ length: 40 }, (_, i) => i));
  assert.equal(r.channels.length, 1);
  assert.deepEqual(r.channels[0], new Array(40).fill(1.5));
});

test('spaces with decimal commas: header, signs, exponents and three columns read right', async () => {
  const named = await both('t v\n0 1,5\n1 -2,25\n2 3,125\n');
  assert.deepEqual(named.names, ['v']);
  assert.deepEqual(named.x, [0, 1, 2]);
  assert.deepEqual(named.channels[0], [1.5, -2.25, 3.125]);

  const exp = await both('0,5 1,5e-3\n1,5 -2,5E+3\n2,5 +4e2\n');
  assert.deepEqual(exp.x, [0.5, 1.5, 2.5]);
  assert.deepEqual(exp.channels[0], [1.5e-3, -2.5e3, 400]);

  const three = await both('  0  1,5  10,25\n  1  2,5  20,25\n  2  3,5  30,25\n');
  assert.deepEqual(three.x, [0, 1, 2]);
  assert.deepEqual(three.channels, [[1.5, 2.5, 3.5], [10.25, 20.25, 30.25]]);

  // A comma in one line only: that value was NaN before (spaces were found, the decimal comma was not).
  const few = await both('0 1\n1 1,5\n2 2\n3 3\n');
  assert.deepEqual(few.channels[0], [1, 1.5, 2, 3]);
});

test('comma-separated text reads as before', async () => {
  const spaced = await both('1, 2, 3\n4, 5, 6\n7, 8, 9\n');
  assert.deepEqual(spaced.x, [1, 4, 7]);
  assert.deepEqual(spaced.channels, [[2, 5, 8], [3, 6, 9]]);

  const header = await both('t,v\n0,1\n1,2\n2,3\n');
  assert.deepEqual(header.names, ['v']);
  assert.deepEqual(header.channels[0], [1, 2, 3]);

  const points = await both('0.5, 1.5\n1.5, 2.5\n');
  assert.deepEqual(points.x, [0.5, 1.5]);
  assert.deepEqual(points.channels[0], [1.5, 2.5]);

  // One column of "1,5": two columns of whole numbers, as before.
  const pairs = await both('1,5\n2,6\n3,7\n');
  assert.deepEqual(pairs.x, [1, 2, 3]);
  assert.deepEqual(pairs.channels[0], [5, 6, 7]);

  const tabs = await both('0\t1,5\n1\t2,5\n');
  assert.deepEqual(tabs.channels[0], [1.5, 2.5]);
  const semis = await both('0;1,5\n1;2,5\n');
  assert.deepEqual(semis.channels[0], [1.5, 2.5]);
  const ws = await both('0 1.5\n1 2.5\n');
  assert.deepEqual(ws.channels[0], [1.5, 2.5]);
});

test('a delimiter given by the visitor still wins over the detection', async () => {
  const { ds } = await streamWaveform(byteSource(new TextEncoder().encode('1,5 2,5\n3,5 4,5\n')), 'a.txt', { precision: 'f64', delimiter: ',' });
  // As comma-separated: three fields, the middle one ("5 2") not a number.
  assert.equal(ds.channels.length, 2);
  assert.deepEqual(Array.from(ds.x), [1, 3]);
  assert.deepEqual(Array.from(ds.channels[1].values), [5, 5]);
});

test('the column mapping preview detects the same as the readers', () => {
  const text = 't v\n0 1,5\n1 2,5\n2 3,5\n';
  const preview = inspectDelimitedText(text);
  assert.ok(preview);
  assert.equal(preview.delimiter, 'ws');
  assert.equal(preview.decimalComma, true);
  assert.deepEqual(preview.headers, ['t', 'v']);
  assert.deepEqual(preview.sampleRows[0], ['0', '1,5']);
  const ds = parseDelimitedWithMapping(text, 'a.txt', { xColumn: 0, includeColumns: [1] });
  assert.deepEqual(Array.from(ds.x), [0, 1, 2]);
  assert.deepEqual(Array.from(ds.channels[0].values), [1.5, 2.5, 3.5]);

  const csv = inspectDelimitedText('t, v\n0, 1\n1, 2\n');
  assert.ok(csv);
  assert.equal(csv.delimiter, ',');
  assert.equal(csv.decimalComma, false);
});
