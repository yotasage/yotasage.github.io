// Tiny files made in memory for the tasks of tasks.mjs, each written out by hand here (not by the site's own code),
// so what a tool reads from one is known beforehand. `give` hands one to a page's file input, as choosing it would.

import { deflateSync } from 'node:zlib';

/** Hands files ({ name, mimeType, buffer }) to a file input of the page: what choosing them in the dialog does. */
export const give = (page, selector, ...files) => page.locator(selector).first().setInputFiles(files, { timeout: 10_000 });

// CRC-32 as PNG wants it (ISO 3309), written out so the PNG does not lean on any library's PNG code.
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** A PNG of `width` × `height` pixels, 8-bit RGB, where `pixel(x, y)` gives [r, g, b]. */
export function png(width, height, pixel = () => [0, 0, 0]) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB, deflate, no filter set, not interlaced
  const rows = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows.set(pixel(x, y), y * (1 + width * 3) + 1 + x * 3);
  const buffer = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
  return { name: `check-${width}x${height}.png`, mimeType: 'image/png', buffer };
}

/** A PDF 1.4 with one page (300 × 200 pt) per text, each text set in Helvetica: objects, cross-reference table and trailer written out. */
export function pdf(name, texts) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  const kids = [];
  for (const text of texts) {
    const stream = `BT /F1 18 Tf 30 100 Td (${text.replace(/[\\()]/g, '\\$&')}) Tj ET`;
    kids.push(objects.length + 1);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length + 2} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let body = '%PDF-1.4\n';
  const at = [];
  objects.forEach((o, i) => { at.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(body, 'latin1') };
}

/** An ASCII STL of a box with one corner at the origin: 12 triangles, normals outwards. Volume a·b·c, surface 2(ab + bc + ca). */
export function stlBox(a, b, c) {
  const v = [[0, 0, 0], [a, 0, 0], [a, b, 0], [0, b, 0], [0, 0, c], [a, 0, c], [a, b, c], [0, b, c]];
  const faces = [[[0, 0, -1], 0, 3, 2, 1], [[0, 0, 1], 4, 5, 6, 7], [[0, -1, 0], 0, 1, 5, 4], [[0, 1, 0], 2, 3, 7, 6], [[-1, 0, 0], 0, 4, 7, 3], [[1, 0, 0], 1, 2, 6, 5]];
  const tri = (n, p, q, r) => `facet normal ${n.join(' ')}\n outer loop\n${[p, q, r].map((i) => `  vertex ${v[i].join(' ')}`).join('\n')}\n endloop\nendfacet\n`;
  const text = `solid box\n${faces.map(([n, p, q, r, s]) => tri(n, p, q, r) + tri(n, p, r, s)).join('')}endsolid box\n`;
  return { name: `box-${a}x${b}x${c}.stl`, mimeType: 'model/stl', buffer: Buffer.from(text) };
}

/** A text file. */
export const text = (name, content, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from(content) });
