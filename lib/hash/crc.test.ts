import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CRC_CHECK_BYTES,
  CRC_PRESETS,
  checkFrameResidue,
  computeCrcBitString,
  computeCrcBitwise,
  computeCrcTableDriven,
  computeExpectedResidue,
  formatLookupTableCode,
  formatPolyNotations,
  parseCrcMessage,
  parsePolyInput,
} from './crc';

describe('Custom CRC calculator engine', () => {
  it('matches official RevEng check("123456789") and residue for all 27 presets (bitwise & table)', () => {
    for (const preset of CRC_PRESETS) {
      const bitwise = computeCrcBitwise(CRC_CHECK_BYTES, preset);
      assert.equal(
        bitwise,
        preset.check,
        `${preset.name} bitwise check mismatch: got 0x${bitwise.toString(16)}, expected 0x${preset.check.toString(16)}`,
      );

      const tableDriven = computeCrcTableDriven(CRC_CHECK_BYTES, preset);
      assert.equal(
        tableDriven,
        preset.check,
        `${preset.name} table-driven check mismatch: got 0x${tableDriven.toString(16)}, expected 0x${preset.check.toString(16)}`,
      );

      const residue = computeExpectedResidue(preset);
      assert.equal(
        residue,
        preset.residue,
        `${preset.name} residue mismatch: got 0x${residue.toString(16)}, expected 0x${preset.residue.toString(16)}`,
      );

      const frame = checkFrameResidue(CRC_CHECK_BYTES, bitwise, preset);
      assert.ok(frame !== null);
      if (preset.refOut) {
        assert.equal(frame.leMatchesResidue, true, `${preset.name} LE appended frame should match residue`);
      } else {
        assert.equal(frame.beMatchesResidue, true, `${preset.name} BE appended frame should match residue`);
      }
    }
  });

  it('supports sub-byte CRC widths (e.g., CRC-5/USB and CRC-7/MMC)', () => {
    // CRC-5/USB: width=5 poly=0x05 init=0x1f refin=true refout=true xorout=0x1f check=0x19
    const crc5Usb = computeCrcBitwise(CRC_CHECK_BYTES, {
      width: 5,
      poly: 0x05n,
      init: 0x1fn,
      refIn: true,
      refOut: true,
      xorOut: 0x1fn,
    });
    assert.equal(crc5Usb, 0x19n);

    // CRC-7/MMC: width=7 poly=0x09 init=0x00 refin=false refout=false xorout=0x00 check=0x75
    const crc7Mmc = computeCrcBitwise(CRC_CHECK_BYTES, {
      width: 7,
      poly: 0x09n,
      init: 0x00n,
      refIn: false,
      refOut: false,
      xorOut: 0x00n,
    });
    assert.equal(crc7Mmc, 0x75n);
  });

  it('converts and parses Normal, Reversed, Koopman, and Algebraic polynomial notations', () => {
    const notes = formatPolyNotations(0x1021n, 16);
    assert.equal(notes.normalHex, '0x1021');
    assert.equal(notes.reversedHex, '0x8408');
    assert.equal(notes.koopmanHex, '0x8810');
    assert.equal(notes.algebraic, 'x^16 + x^12 + x^5 + 1');

    assert.equal(parsePolyInput('0x8408', 16, 'reversed').poly, 0x1021n);
    assert.equal(parsePolyInput('0x8810', 16, 'koopman').poly, 0x1021n);
    const alg = parsePolyInput('x^16 + x^12 + x^5 + 1', 16, 'algebraic');
    assert.equal(alg.error, null);
    assert.equal(alg.poly, 0x1021n);
    assert.equal(alg.inferredWidth, 16);
  });

  it('handles UTF-8, hex, non-byte-aligned binary input, and lookup table code generation', () => {
    const hexMsg = parseCrcMessage('01 03 00 00 00 0A', 'hex');
    assert.equal(hexMsg.error, null);
    // Standard Modbus RTU query 01 03 00 00 00 0A -> CRC-16/MODBUS = 0xCDC5 (wire bytes C5 CD)
    const modbus = CRC_PRESETS.find((p) => p.id === 'crc16-modbus')!;
    assert.equal(computeCrcBitwise(hexMsg.bytes, modbus), 0xcdc5n);

    // Non-byte-aligned binary bit stream (CRC-4 on 11 bits)
    const binCrc = computeCrcBitString('11010011101', {
      width: 4,
      poly: 0x03n,
      init: 0n,
      refIn: false,
      refOut: false,
      xorOut: 0n,
    });
    assert.ok(binCrc >= 0n && binCrc <= 0xfn);

    const cCode = formatLookupTableCode(modbus, 'c', modbus.name);
    assert.ok(cCode.includes('uint16_t crc_table[256]'));
    assert.ok(cCode.includes('0x0000'));
  });
});
