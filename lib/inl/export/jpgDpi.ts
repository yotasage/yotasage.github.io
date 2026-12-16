/**
 * E4b (D88): a JPEG's density in dots per inch, written into and read from its JFIF APP0 segment, as pngDpi.ts does
 * for a PNG's pHYs chunk. The browser's canvas encoder writes a JFIF header with an aspect ratio only (units 0,
 * density 1:1), so a JPG at 300 DPI would open at 72 or 96 in an office program; `withJpgDpi` sets units 1 (dots per
 * inch) and both densities, or puts a JFIF segment right after SOI when the file has none (an Exif-only JPEG).
 */

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;
const APP0 = 0xe0;
/** "JFIF\0" */
const JFIF = [0x4a, 0x46, 0x49, 0x46, 0x00];

const isJpeg = (b: Uint8Array): boolean => b.length >= 4 && b[0] === 0xff && b[1] === SOI;

/** The offset of the JFIF APP0 segment's marker, or -1 (segments before the scan only). */
function jfifAt(b: Uint8Array): number {
  let at = 2;
  while (at + 4 <= b.length) {
    if (b[at] !== 0xff) return -1;
    const m = b[at + 1];
    // Fill bytes before a marker.
    if (m === 0xff) {
      at++;
      continue;
    }
    if (m === SOS || m === EOI) return -1;
    // Markers without a length (RSTn, TEM).
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) {
      at += 2;
      continue;
    }
    const len = (b[at + 2] << 8) | b[at + 3];
    if (len < 2) return -1;
    if (m === APP0 && len >= 16 && at + 4 + 12 <= b.length && JFIF.every((c, i) => b[at + 4 + i] === c)) return at;
    at += 2 + len;
  }
  return -1;
}

const clampDpi = (dpi: number): number => Math.min(65535, Math.max(1, Math.round(Number.isFinite(dpi) ? dpi : 72)));

/** A copy of the JPEG `jpg` that says `dpi` dots per inch (rounded, 1–65535). Throws when it is not a JPEG. */
export function withJpgDpi(jpg: Uint8Array, dpi: number): Uint8Array {
  if (!isJpeg(jpg)) throw new Error('Not a JPEG file');
  const d = clampDpi(dpi);
  const at = jfifAt(jpg);
  if (at >= 0) {
    const out = jpg.slice();
    out[at + 11] = 1;
    out[at + 12] = d >> 8;
    out[at + 13] = d & 0xff;
    out[at + 14] = d >> 8;
    out[at + 15] = d & 0xff;
    return out;
  }
  // FF E0, length 16, "JFIF\0", version 1.02, units 1, X and Y density, no thumbnail.
  const seg = [0xff, APP0, 0x00, 0x10, ...JFIF, 0x01, 0x02, 0x01, d >> 8, d & 0xff, d >> 8, d & 0xff, 0x00, 0x00];
  const out = new Uint8Array(jpg.length + seg.length);
  out.set(jpg.subarray(0, 2), 0);
  out.set(seg, 2);
  out.set(jpg.subarray(2), 2 + seg.length);
  return out;
}

/** The JPEG's horizontal density in dots per inch (dots per cm converted), or null when it has none (units 0, no JFIF). */
export function jpgDpi(jpg: Uint8Array): number | null {
  if (!isJpeg(jpg)) return null;
  const at = jfifAt(jpg);
  if (at < 0) return null;
  const units = jpg[at + 11];
  const x = (jpg[at + 12] << 8) | jpg[at + 13];
  if (x === 0) return null;
  if (units === 1) return x;
  if (units === 2) return Math.round(x * 2.54);
  return null;
}
