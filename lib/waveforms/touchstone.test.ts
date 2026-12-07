// Step N1d-5 of docs/plotter/plan.md: the Touchstone reader (touchstone.ts) and the R&S VNA ASCII export (znbCsv.ts)
// on small files written out here: version 2.0 keywords (12_21 order, Lower/Upper, per-port [Reference], the
// information block, [End]), the 2-port noise block of both versions kept out of the traces, Y/Z/H/G with their units
// and the version 1 normalisation, every frequency unit and data format, the port count from the rows alone and of
// a `.ts` file, the instrument from an *IDN? comment, recognition by content, and the ZNB CSV header test.
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWaveformText } from './loaders';
import { byteSource, streamWaveform } from './stream/index';
import { looksTouchstone, parseTouchstoneText } from './touchstone';
import { isZnbCsv, parseZnbCsv } from './znbCsv';

const db = (re: number, im: number) => 20 * Math.log10(Math.hypot(re, im));
const deg = (re: number, im: number) => Math.atan2(im, re) * (180 / Math.PI);
const field = (ds: { sourceInfo?: { fields: { key: string; value: string }[] } }, k: string) => ds.sourceInfo?.fields.find((f) => f.key === k)?.value;
const ch = (ds: { channels: { name: string; values: Float64Array; unit: string }[] }, name: string) => {
  const c = ds.channels.find((x) => x.name === name);
  assert.ok(c, `no trace ${name}: ${ds.channels.map((x) => x.name).join(', ')}`);
  return c;
};

test('version 2.0 2-port with 12_21 order, per-port reference, information block and [End] in a .ts file', () => {
  const text = [
    '! Rohde-Schwarz,ZNB8-4Port,1311601044102961,2.82',
    '[Version] 2.0',
    '# MHz S RI R 50',
    '[Number of Ports] 2',
    '[Two-Port Data Order] 12_21',
    '[Number of Frequencies] 2',
    '[Reference] 50 75',
    '[Begin Information]',
    '9 9 9',
    '[End Information]',
    '[Network Data]',
    '1 0.1 0.2 0.3 0.4 0.5 0.6 0.7 0.8',
    '2.5 0.2 0.1 0.4 0.3 0.6 0.5 0.8 0.7',
    '[End]',
    '3 0 0 0 0 0 0 0 0',
  ].join('\r\n');
  const ds = parseWaveformText(text, 'dut.ts');
  assert.equal(ds.format, 'touchstone');
  assert.deepEqual([...ds.x], [1e6, 2.5e6]);
  assert.deepEqual(ds.channels.map((c) => c.name), ['S11 [dB]', 'S11 [deg]', 'S21 [dB]', 'S21 [deg]', 'S12 [dB]', 'S12 [deg]', 'S22 [dB]', 'S22 [deg]']);
  // 12_21: the second pair is S12, the third S21.
  assert.equal(ch(ds, 'S12 [dB]').values[0], db(0.3, 0.4));
  assert.equal(ch(ds, 'S21 [deg]').values[1], deg(0.6, 0.5));
  assert.equal(field(ds, 'Reference'), '50, 75');
  assert.equal(field(ds, 'Two-port data order'), '12_21');
  assert.equal(field(ds, 'Ports'), '2');
  assert.equal(ds.sourceInfo?.reader, 'touchstone');
  assert.deepEqual(ds.sourceInfo?.instrument, { vendor: 'Rohde & Schwarz', family: 'ZNB', model: 'ZNB8-4Port', serial: '1311601044102961', firmware: '2.82' });
});

test('Lower and Upper matrices fill the symmetric entries; [Reference] on the next line', () => {
  const lower = ['[Version] 2.0', '# GHz S MA R 50', '[Number of Ports] 3', '[Number of Frequencies] 2', '[Reference]', '50 75', '25', '[Matrix Format] Lower', '[Network Data]', '1 0.11 1', '0.21 2 0.22 3', '0.31 4 0.32 5 0.33 6', '2 0.11 1 0.21 2 0.22 3 0.31 4 0.32 5 0.33 6'].join('\n');
  const upper = ['[Version] 2.0', '# GHz S MA R 50', '[Number of Ports] 3', '[Number of Frequencies] 2', '[Matrix Format] Upper', '[Network Data]', '1 0.11 1 0.21 2 0.31 4', '0.22 3 0.32 5', '0.33 6', '2 0.11 1 0.21 2 0.31 4 0.22 3 0.32 5 0.33 6'].join('\n');
  for (const [name, text] of [['l.ts', lower], ['u.ts', upper]]) {
    const ds = parseTouchstoneText(text, name);
    assert.equal(ds.channels.length, 18);
    assert.equal(ch(ds, 'S12 [deg]').values[0], 2);
    assert.equal(ch(ds, 'S21 [deg]').values[1], 2);
    assert.equal(ch(ds, 'S13 [dB]').values[0], 20 * Math.log10(0.31));
    assert.equal(ch(ds, 'S32 [deg]').values[1], 5);
    assert.equal(ch(ds, 'S33 [deg]').values[0], 6);
  }
  assert.equal(field(parseTouchstoneText(lower, 'l.ts'), 'Reference'), '50, 75, 25');
  assert.equal(field(parseTouchstoneText(upper, 'u.ts'), 'Matrix format'), 'Upper');
});

test('a 2-port noise block is kept out of the traces in both versions', () => {
  const v1 = ['# GHz S MA R 50', '1 0.5 10 0.9 20 0.01 30 0.4 40', '2 0.5 11 0.9 21 0.01 31 0.4 41', '3 0.5 12 0.9 22 0.01 32 0.4 42', '! noise', '1 0.5 0.4 45 0.2', '2 0.6 0.4 46 0.2'].join('\n');
  const a = parseTouchstoneText(v1, 'n.s2p');
  assert.equal(a.x.length, 3);
  assert.equal(ch(a, 'S22 [deg]').values[2], 42);
  assert.match(a.warnings.join(' '), /noise parameters \(2 point\(s\), 1000000000 to 2000000000 Hz\)/);
  assert.equal(field(a, 'Noise data'), '2 point(s), not plotted');
  const v2 = ['[Version] 2.0', '#', '[Number of Ports] 2', '[Two-Port Data Order] 21_12', '[Number of Frequencies] 2', '[Number of Noise Frequencies] 1', '[Network Data]', '2 .95 -26 3.57 157 .04 76 .66 -14', '22 .60 -144 1.30 40 .14 40 .56 -85', '[Noise Data]', '4 .7 .64 69 19', '[End]'].join('\n');
  const b = parseTouchstoneText(v2, 'n.ts');
  assert.deepEqual([...b.x], [2e9, 22e9]);
  assert.equal(ch(b, 'S21 [deg]').values[1], 40);
  assert.equal(b.warnings.length, 1);
});

test('Y, Z, H and G: units, version 1 de-normalised, version 2 as written, DB format', () => {
  const y1 = parseTouchstoneText('# kHz Y RI R 50\n1 0.5 0\n2 0 1\n', 'y.s1p');
  assert.deepEqual(y1.channels.map((c) => `${c.name}|${c.unit}`), ['Y11 [S]|S', 'Y11 [deg]|deg']);
  assert.equal(y1.channels[0].values[0], 0.5 / 50);
  assert.equal(y1.x[1], 2000);
  const z1 = parseTouchstoneText('# Hz Z MA R 75\n100 0.99 -4\n200 0.8 -22\n', 'z.s1p');
  assert.equal(z1.channels[0].values[0], 0.99 * 75);
  assert.equal(z1.channels[0].unit, 'Ω');
  assert.match(field(z1, 'Normalised') ?? '', /R = 75/);
  const z2 = parseTouchstoneText('[Version] 2.0\n# MHz Z DB R 20\n[Number of Ports] 1\n100 40 -4\n200 20 -22\n', 'z.ts');
  assert.equal(z2.channels[0].values[0], 100);
  assert.equal(z2.channels[0].values[1], 10);
  const h = parseTouchstoneText('# GHz H MA R 50\n1 1 0 2 0 3 0 4 0\n2 1 0 2 0 3 0 4 0\n', 'h.s2p');
  assert.deepEqual(h.channels.map((c) => c.name), ['H11 [Ω]', 'H11 [deg]', 'H21 [dB]', 'H21 [deg]', 'H12 [dB]', 'H12 [deg]', 'H22 [S]', 'H22 [deg]']);
  assert.equal(h.channels[0].values[0], 50);
  assert.equal(h.channels[2].values[0], 20 * Math.log10(2));
  assert.equal(h.channels[6].values[0], 4 / 50);
  const g = parseTouchstoneText('[Version] 2.0\n# GHz G MA R 50\n[Number of Ports] 2\n[Two-Port Data Order] 21_12\n1 1 0 2 0 3 0 4 0\n2 1 0 2 0 3 0 4 0\n', 'g.ts');
  assert.equal(g.channels[0].name, 'G11 [S]');
  assert.equal(g.channels[0].values[0], 1);
  assert.equal(g.channels[6].name, 'G22 [Ω]');
});

test('port count from the rows (pasted 3-port), more than 9 ports, negative MA magnitude, a zero at -360 dB', () => {
  const rec = (f: number) => [`${f} 0.1 0 0.2 0 0.3 0 `, '0.4 0 0.5 0 0.6 0', '0.7 0 0.8 0 -0.9 10'].join('\n');
  const ds = parseWaveformText(`! pasted\n# GHz S MA R 50\n${rec(1)}\n${rec(2)}\n`, 'pasted.txt');
  assert.equal(ds.format, 'touchstone');
  assert.equal(ds.channels.length, 18);
  assert.equal(ch(ds, 'S33 [dB]').values[0], 20 * Math.log10(0.9));
  assert.equal(ch(ds, 'S33 [deg]').values[0], 190);
  const n = 10;
  const row = (f: number) => `${f} ${Array.from({ length: n * n }, (_, k) => `${k === 1 ? 0 : 0.5} ${k}`).join(' ')}`;
  const big = parseTouchstoneText(`# GHz S MA R 50\n${row(1)}\n${row(2)}\n`, 'b.s10p');
  assert.equal(big.channels.length, 200);
  assert.equal(ch(big, 'S10_10 [deg]').values[0], 99);
  assert.equal(ch(big, 'S1_2 [dB]').values[1], -360);
});

test('recognition: .snp names, [Version], option lines; not ordinary CSV comments', () => {
  assert.ok(looksTouchstone('', 'a.s12p'));
  assert.ok(looksTouchstone('! c\n[Version] 2.0\n', 'a.ts'));
  assert.ok(looksTouchstone('! c\n#  HZ   S   RI   R     50.00 \n1 2 3', 'a.txt'));
  assert.ok(!looksTouchstone('# time voltage\n0,1\n', 'a.csv'));
  assert.ok(!looksTouchstone('time,v\n# s\n', 'a.csv'));
  assert.ok(looksTouchstone('# s ri\n', 'a.ts'));
  assert.ok(!looksTouchstone('# s\n1 2 3\n', 'a.ts'));
});

test('refusals: port count, reference count, data order, words, 1 point', () => {
  assert.throws(() => parseTouchstoneText('[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 99999\n', 'x.ts'), /channels/i);
  assert.throws(() => parseTouchstoneText('[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 1\n[Reference] 50 50\n1 0 0\n2 0 0\n', 'x.ts'), /\[Reference\] has 2/);
  assert.throws(() => parseTouchstoneText('[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 2\n[Two-Port Data Order] 11\n', 'x.ts'), /12_21 or 21_12/);
  assert.throws(() => parseTouchstoneText('# GHz S RI R 50\n1 0 x\n2 0 0\n', 'x.s1p'), /"x" is not a number/);
  assert.throws(() => parseTouchstoneText('# GHz S RI R 50\n1 0 0\n', 'x.s1p'), /fewer than 2/);
  assert.throws(() => parseTouchstoneText('# GHz S RI R 50\n1 0 0 0\n2 0 0 0\n', 'x.txt'), /port count/);
});

test('R&S VNA ASCII export: the manual example, decimal comma, streamed', async () => {
  const text = 'freq;reTrc1_S21;imTrc1_S21;reMem2[Trc1]_S21;imMem2[Trc1]_S21;\n300000.000000;0.5;-0.5;0.25;0.0;\n600000.000000;0.1;0.2;0.3;0.4;\n';
  assert.ok(isZnbCsv(text));
  assert.ok(!isZnbCsv('freq;v1;v2\n1;2;3\n'));
  assert.ok(!isZnbCsv('freq,reA,imA\n1,2,3\n'));
  const ds = parseWaveformText(text, 'trace.csv');
  assert.equal(ds.sourceInfo?.reader, 'rsZnbCsv');
  assert.deepEqual(ds.channels.map((c) => c.name), ['Trc1 S21 [dB]', 'Trc1 S21 [deg]', 'Mem2[Trc1] S21 [dB]', 'Mem2[Trc1] S21 [deg]']);
  assert.equal(ds.channels[0].values[0], db(0.5, -0.5));
  assert.equal(ds.channels[3].values[1], deg(0.3, 0.4));
  assert.deepEqual([...ds.x], [300000, 600000]);
  assert.equal(ds.xUnit, 'Hz');
  assert.equal(ds.sourceInfo?.instrument?.vendor, 'Rohde & Schwarz');
  const streamed = await streamWaveform(byteSource(new TextEncoder().encode(text)), 'trace.csv');
  assert.equal(streamed.ds.channels[3].values[1], deg(0.3, 0.4));
  const dc = parseZnbCsv('freq;dbTrc1_S11;angTrc1_S11;\n1000;-3,5;45,25;\n2000;-4,5;-10,5;\n', 'dc.csv');
  assert.deepEqual([...dc.channels[0].values], [-3.5, -4.5]);
  assert.deepEqual([...dc.channels[1].values], [45.25, -10.5]);
  assert.equal(field(dc, 'Decimal comma'), 'yes');
  const pw = parseZnbCsv('power;magTrc1_b2/a1Src1;angTrc1_b2/a1Src1;\n-10;0.5;1;\n0;0.25;2;\n', 'p.csv');
  assert.equal(pw.xName, 'Power');
  assert.equal(pw.xUnit, 'dBm');
  assert.equal(pw.channels[0].values[1], 20 * Math.log10(0.25));
});
