// BL61: where the codewords of QR Code Model 1 go. The digest is of the module diagrams of versions 1 to 10 on Wikimedia
// Commons ("Model 1 QR Version 1 Layout.svg" and on; Bobmath, public domain), read on 2026-12-24: every codeword's eight
// modules (four for the first), in the order the diagrams draw them. The diagrams were not made with this site's code, nor
// with ZXing-C++'s, whose placement it follows. The numbers of codewords are those of ISO/IEC 18004:2000 table M.1.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { buildFunctionPatterns, model1CodewordPositions } from './matrix';

const CODEWORDS = [26, 46, 72, 100, 134, 170, 212, 256, 306, 358, 416, 476, 542, 610];
const DIAGRAMS = '5bb2b08a59d385341c0a3851102fca9100af9677d51978cb0ac41db5de5b0852';

test('Model 1: every codeword is where the published diagrams have it, in their order (versions 1 to 10)', () => {
  const h = createHash('sha256');
  for (let v = 1; v <= 10; v++) {
    const cws = model1CodewordPositions(17 + 4 * v).map((c, i) => c.filter((_, k) => i > 0 || k >= 4).map((q) => q.join(',')).sort().join(' '));
    h.update(`${v}:${cws.join('|')};`);
  }
  assert.equal(h.digest('hex'), DIAGRAMS);
});

test('Model 1: the codewords fill what the function patterns leave, and are as many as the standard says (versions 1 to 14)', () => {
  for (let v = 1; v <= 14; v++) {
    const size = 17 + 4 * v;
    const cws = model1CodewordPositions(size);
    assert.equal(cws.length, CODEWORDS[v - 1], `version ${v}`);
    const g = buildFunctionPatterns('qr1', v);
    const seen = new Set(cws.flat().map(([x, y]) => y * size + x));
    assert.equal(seen.size, 8 * cws.length, `version ${v}: no module twice`);
    let left = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!g.isFunction(x, y) && !seen.has(y * size + x)) left++;
    assert.equal(left, 0, `version ${v}: no module left over`);
  }
});
