// Area `files` of `npm run ui` (A3): files from the page's file input go through the plotter's readers. An
// LTspice-layout .raw opens with its names (E20, E21), a Rohde & Schwarz RTB header and data pair picked together
// opens as one dataset (BL225), and a CSV with a short line shows its file, line and column with the readers' fix as
// a button, which reads it (E23, P23).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, closeArea, idle, openArea, waitFor } from './ui-lib.mjs';

const A = 'files';
const RTB = join(dirname(fileURLToPath(import.meta.url)), '..', 'plotter', 'fixtures', 'real', 'rtb2004');
const bin = (name, buffer) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) });

/** An LTspice binary .raw: UTF-16LE header, float64 time and float32 values per point. */
function ltspiceRaw(n) {
  const head = ['Title: * fft ui', 'Date: Mon Dec  7 00:00:00 2026', 'Plotname: Transient Analysis', 'Flags: real forward', 'No. Variables: 3', `No. Points: ${n}`, 'Offset:   0.0000000000000000e+000', 'Command: Linear Technology Corporation LTspice XVII', 'Variables:', '\t0\ttime\ttime', '\t1\tV(outp)\tvoltage', '\t2\tV(outn)\tvoltage', 'Binary:', ''].join('\n');
  const hb = Buffer.from(head, 'utf16le');
  const d = new DataView(new ArrayBuffer(n * 16));
  for (let i = 0; i < n; i++) {
    const v = Math.sin((2 * Math.PI * 37 * i) / n);
    d.setFloat64(16 * i, i * 1e-6, true);
    d.setFloat32(16 * i + 8, v, true);
    d.setFloat32(16 * i + 12, -v, true);
  }
  return Buffer.concat([hb, Buffer.from(d.buffer)]);
}

const options = (page, sel) => page.locator(`${sel} option`).allTextContents();

async function spiceNames(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    await page.locator('[data-testid=fft-file-input]').setInputFiles(bin('sim.raw', ltspiceRaw(4096)));
    const d = await idle(page, 30_000, (s) => s.active === 'sim.raw');
    const cols = d ? await options(page, '#fft-col-a') : [];
    const ok = !!d && cols.some((c) => c.includes('V(outp)')) && cols.some((c) => c.includes('V(outn)')) && d.kind === 'diff';
    check(A, 'an LTspice .raw from the file input opens with its names (time, V(outp), V(outn)) and the pair as differential', ok,
      d ? `columns ${cols.join(' | ')}; signal ${d.kind}; ${d.full} samples` : 'not opened within 30 s');
  } finally {
    await closeArea(A, context, page);
  }
}

async function rtbPair(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    await page.locator('[data-testid=fft-file-input]').setInputFiles([
      bin('WFMSS01.FLT', readFileSync(join(RTB, 'WFMSS01.FLT'))),
      bin('WFMSS01.FXM', readFileSync(join(RTB, 'WFMSS01.FXM'))),
    ]);
    const d = await idle(page, 30_000, (s) => /WFMSS01/i.test(s.active));
    const errors = await page.locator('[data-testid=fft-read-error]').count();
    const files = await page.locator('[class*=datasetNameBtn]').allTextContents();
    const ok = !!d && errors === 0 && Number(d.full) > 0 && files.filter((f) => /WFMSS01/i.test(f)).length === 1;
    check(A, 'an RTB .FXM and .FLT picked together open as one dataset', ok, d ? `"${d.active}", ${d.full} samples, ${errors} errors, files ${files.join(', ')}` : `not opened within 30 s; ${errors} errors`);
  } finally {
    await closeArea(A, context, page);
  }
}

async function badLine(browser, base) {
  const { context, page } = await openArea(browser, base, A);
  try {
    const rows = Array.from({ length: 64 }, (_, i) => `${i * 1e-6},${Math.sin(i / 3)}`);
    rows.splice(20, 1, '2e-5');
    await page.locator('[data-testid=fft-file-input]').setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from(`t,v\n${rows.join('\n')}\n`) });
    const err = await waitFor(page, async () => {
      const e = page.locator('[data-testid=fft-read-error]');
      return (await e.count()) ? { line: await e.first().getAttribute('data-line'), column: await e.first().getAttribute('data-column'), text: await e.first().innerText() } : null;
    }, 30_000);
    check(A, 'a short line in a CSV shows the file, line and column', !!err && err.line === '22' && /bad\.csv/.test(err.text) && /22/.test(err.text),
      err ? `line ${err.line}, column ${err.column}: "${err.text.replace(/\s+/g, ' ').slice(0, 140)}"` : 'no error shown within 30 s');
    const fix = page.locator('[data-testid=fft-read-error] button[data-fix=skip-bad-lines]');
    let fixed = null;
    if (await fix.count()) {
      await fix.click();
      fixed = await idle(page, 30_000, (s) => s.active === 'bad.csv');
    }
    const note = fixed ? await page.locator('[data-testid=fft-read-note][data-key=skipped]').count() : 0;
    check(A, "the error's fix (skip unreadable lines) reads the file, with a note of the line skipped", !!fixed && Number(fixed.full) > 0 && note === 1,
      fixed ? `${fixed.full} samples, note ${note ? 'shown' : 'missing'}` : 'no fix button, or the file was not read');
  } finally {
    await closeArea(A, context, page);
  }
}

/** Area `files`. */
export async function runFiles(browser, base) {
  for (const f of [spiceNames, rtbPair, badLine]) {
    try {
      await f(browser, base);
    } catch (e) {
      check(A, `${f.name}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
}
