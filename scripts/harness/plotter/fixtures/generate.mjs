// Writes the required fixtures of docs/plotter/performance.md §3 into fixtures/out/ (git-ignored), from the
// deterministic signals of signals.mjs, plus the hostile workspaces and archives of security.md §7 into
// fixtures/out/hostile/. Node only. A file whose size and SHA-256 match manifest.json (same GEN_VERSION) is kept;
// `--force` rewrites everything; `--only name,name` limits the run. Large files are streamed in chunks.

import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keysightBinFile, keysightBinSet, ltspiceRawHeader, ngspiceRawHeader, npyBytes, npyHeader, rtbDataBytes, rtbHeaderXml, wavFloat32Header, zipBytes } from './formats.mjs';
import { hostileWorkspaces, traversalNpz } from './hostile.mjs';
import { touchstoneSet, znbCsvSet } from './touchstone.mjs';
import { hmcLogSet } from './hmclog.mjs';
import { BODE_LOOPS, bodeRawText } from './bode.mjs';
import { GEN_VERSION, S10M, S10M_NAMES, S1M, SBOMB, SCSV, SMESSY, SNU, SRAW, SRTB, SVCD, SXY, vcdEvents, vcdInitial } from './signals.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const OUT = join(here, 'out');
const MANIFEST = join(OUT, 'manifest.json');
const args = process.argv.slice(2);
const force = args.includes('--force');
const onlyArg = args.find((a) => a.startsWith('--only'));
const only = onlyArg ? new Set((onlyArg.split('=')[1] ?? args[args.indexOf(onlyArg) + 1] ?? '').split(',')) : null;

/** Chunked writer that hashes as it goes. */
class Sink {
  constructor(path) {
    this.fd = openSync(path, 'w');
    this.hash = createHash('sha256');
    this.bytes = 0;
    this.parts = [];
    this.pending = 0;
  }
  buf(b) {
    this.parts.push(b);
    this.pending += b.length;
    if (this.pending >= 8 << 20) this.flush();
  }
  text(s) { this.buf(Buffer.from(s, 'utf8')); }
  flush() {
    if (!this.pending) return;
    const b = this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts);
    writeSync(this.fd, b);
    this.hash.update(b);
    this.bytes += b.length;
    this.parts = [];
    this.pending = 0;
  }
  close() {
    this.flush();
    closeSync(this.fd);
    return { bytes: this.bytes, sha256: this.hash.digest('hex') };
  }
}

function hashFile(path) {
  const h = createHash('sha256');
  const fd = openSync(path, 'r');
  const b = Buffer.alloc(16 << 20);
  let n;
  while ((n = readSync(fd, b, 0, b.length, null)) > 0) h.update(b.subarray(0, n));
  closeSync(fd);
  return h.digest('hex');
}

// --- the fixtures -------------------------------------------------------------------------------------------
const FIXTURES = [
  {
    name: 'gen-1M-2ch',
    file: 'gen-1M-2ch.npz',
    format: 'npz (stored ZIP of three float64 .npy: t, sine_noise, square)',
    write(s) {
      const { n } = S1M;
      const t = new Float64Array(n), a = new Float64Array(n), b = new Float64Array(n);
      for (let i = 0; i < n; i++) { t[i] = S1M.t(i); a[i] = S1M.sine(i); b[i] = S1M.square(i); }
      s.buf(zipBytes([
        { name: 't.npy', data: npyBytes(t), method: 0 },
        { name: 'sine_noise.npy', data: npyBytes(a), method: 0 },
        { name: 'square.npy', data: npyBytes(b), method: 0 },
      ]));
      return { samples: n, channels: 2 };
    },
  },
  {
    name: 'gen-10M-4ch',
    file: 'gen-10M-4ch.wav',
    format: 'WAV, IEEE float32, 4 channels, 100 MS/s',
    write(s) {
      const { n } = S10M;
      s.buf(wavFloat32Header(4, S10M.fs, n));
      const CH = 1 << 18;
      const f = new Float32Array(CH * 4);
      for (let i0 = 0; i0 < n; i0 += CH) {
        const m = Math.min(CH, n - i0);
        for (let j = 0; j < m; j++) {
          const i = i0 + j;
          f[4 * j] = S10M.sine(i); f[4 * j + 1] = S10M.chirp(i); f[4 * j + 2] = S10M.square(i); f[4 * j + 3] = S10M.prbs(i);
        }
        s.buf(Buffer.from(new Float32Array(f.subarray(0, 4 * m)).buffer));
      }
      return { samples: n, channels: 4, names: S10M_NAMES };
    },
  },
  {
    name: 'gen-10M-nonuniform',
    file: 'gen-10M-nonuniform.raw',
    format: 'ngspice-style binary .raw (ASCII header, float64 time and v(out))',
    write(s) {
      const { n } = SNU;
      s.buf(ngspiceRawHeader('gen-10M-nonuniform jittered transient', [['time', 'time'], ['v(out)', 'voltage']], n));
      const CH = 1 << 18;
      const f = new Float64Array(CH * 2);
      for (let i0 = 0; i0 < n; i0 += CH) {
        const m = Math.min(CH, n - i0);
        for (let j = 0; j < m; j++) { const t = SNU.t(i0 + j); f[2 * j] = t; f[2 * j + 1] = SNU.v(t); }
        s.buf(Buffer.from(new Float64Array(f.subarray(0, 2 * m)).buffer));
      }
      return { samples: n, channels: 1 };
    },
  },
  {
    name: 'gen-xy-500k',
    file: 'gen-xy-500k.csv',
    format: 'CSV, comma, decimal point, header t [s],x [V],y [V]',
    write(s) {
      s.text('t [s],x [V],y [V]\n');
      let chunk = [];
      for (let i = 0; i < SXY.n; i++) {
        chunk.push(`${SXY.tText(i)},${SXY.xText(i)},${SXY.yText(i)}\n`);
        if (chunk.length === 65536) { s.text(chunk.join('')); chunk = []; }
      }
      s.text(chunk.join(''));
      return { samples: SXY.n, channels: 2 };
    },
  },
  {
    name: 'gen-csv-100MB',
    file: 'gen-csv-100MB.csv',
    format: 'CSV, comma, decimal point, header with units; rows of gen-10M-4ch until 100 MB',
    write(s) {
      s.text(`${SCSV.header}\n`);
      let written = SCSV.header.length + 1;
      let rows = 0;
      let chunk = [];
      while (written < SCSV.targetBytes) {
        const line = `${SCSV.row(rows)}\n`;
        chunk.push(line);
        written += line.length;
        rows++;
        if (chunk.length === 65536) { s.text(chunk.join('')); chunk = []; }
      }
      s.text(chunk.join(''));
      return { samples: rows, channels: 4 };
    },
  },
  {
    name: 'gen-csv-messy',
    file: 'gen-csv-messy.csv',
    format: 'CSV, semicolon, decimal comma, CRLF, timestamp column first, units in the header, broken line 1042',
    write(s) {
      const lines = [SMESSY.header];
      for (let i = 0; i < SMESSY.rows; i++) lines.push(lines.length + 1 === SMESSY.brokenLine ? SMESSY.broken(i) : SMESSY.line(i));
      s.text(`${lines.join('\r\n')}\r\n`);
      return { samples: SMESSY.rows, channels: 4, brokenLine: SMESSY.brokenLine };
    },
  },
  {
    name: 'gen-raw-50MB',
    file: 'gen-raw-50MB.raw',
    format: 'LTspice-style binary .raw (UTF-16LE header, time float64, 3 × float32)',
    write(s) {
      const { n } = SRAW;
      s.buf(ltspiceRawHeader('* gen-raw-50MB harness transient', SRAW.vars, n));
      const CH = 1 << 18;
      const b = Buffer.alloc(CH * 20);
      for (let i0 = 0; i0 < n; i0 += CH) {
        const m = Math.min(CH, n - i0);
        for (let j = 0; j < m; j++) {
          const t = SRAW.t(i0 + j);
          const o = 20 * j;
          b.writeDoubleLE(t, o); b.writeFloatLE(SRAW.vin(t), o + 8); b.writeFloatLE(SRAW.vout(t), o + 12); b.writeFloatLE(SRAW.ir1(t), o + 16);
        }
        s.buf(Buffer.from(b.subarray(0, 20 * m)));
      }
      return { samples: n, channels: 3 };
    },
  },
  ...['flt', 'bin'].map((kind) => {
    const S = SRTB[kind];
    const fmt = kind === 'flt' ? 'REAL32' : 'UINT16';
    const base = `gen-rtb-${kind}-40MB`;
    return {
      name: base,
      file: `${base}.${kind.toUpperCase()}`,
      format: `R&S RTB2000 ${fmt} little-endian data file; header ${base}.${kind === 'flt' ? 'FXM' : 'BXM'} (N1r)`,
      companion: {
        file: `${base}.${kind === 'flt' ? 'FXM' : 'BXM'}`,
        text: rtbHeaderXml({ source: S.source, xStart: S.xStart, xStop: S.xStart + (S.n - 1) * S.dt, yStart: S.yStart, yStop: S.yStop, recordLength: S.n, dataFormat: fmt }),
      },
      write(s) {
        const CH = 1 << 20;
        for (let i0 = 0; i0 < S.n; i0 += CH) s.buf(rtbDataBytes(kind === 'flt' ? S.v : S.code, fmt, 0, i0, Math.min(CH, S.n - i0)));
        return { samples: S.n, channels: 1 };
      },
    };
  }),
  // N6: Bode data of a second- and a third-order loop with known margins (ngspice ASCII, complex AC).
  ...Object.entries(BODE_LOOPS).map(([name, L]) => ({
    name,
    file: `${name}.raw`,
    format: `ngspice-style ASCII .raw, complex AC sweep 1 Hz to 1 MHz, 50 points a decade, v(out) = L(jw), ${L.text} (N6)`,
    write(s) {
      s.text(bodeRawText(name));
      return { samples: 301, channels: 1 };
    },
  })),
  {
    name: 'gen-vcd-large',
    file: 'gen-vcd-large.vcd',
    format: 'VCD, timescale 1 ns, 24 wires + 8 eight-bit buses in two scopes, 1M transitions',
    write(s) {
      const head = ['$date Fri Dec  4 12:00:00 2026 $end', '$version plotter harness $end', '$timescale 1ns $end', '$scope module tb $end'];
      for (const scope of ['dut', 'io']) {
        head.push(`$scope module ${scope} $end`);
        for (const sig of SVCD.signals.filter((x) => x.scope === `tb.${scope}`)) {
          head.push(`$var ${sig.width === 1 ? 'wire' : 'reg'} ${sig.width} ${sig.id} ${sig.name}${sig.width > 1 ? ` [${sig.width - 1}:0]` : ''} $end`);
        }
        head.push('$upscope $end');
      }
      head.push('$upscope $end', '$enddefinitions $end', '#0', '$dumpvars');
      const init = vcdInitial();
      SVCD.signals.forEach((sig, k) => head.push(sig.width === 1 ? `${init[k]}${sig.id}` : `b${init[k].toString(2)} ${sig.id}`));
      head.push('$end');
      s.text(`${head.join('\n')}\n`);
      let chunk = [];
      vcdEvents(
        (time) => {
          chunk.push(`#${time}`);
          if (chunk.length > 200_000) { s.text(`${chunk.join('\n')}\n`); chunk = []; }
        },
        (sig, v) => chunk.push(SVCD.signals[sig].width === 1 ? `${v}${SVCD.signals[sig].id}` : `b${v.toString(2)} ${SVCD.signals[sig].id}`)
      );
      s.text(`${chunk.join('\n')}\n`);
      return { signals: 32, transitions: SVCD.steps * SVCD.perStep, timeSteps: SVCD.steps };
    },
  },
  {
    name: 'gen-npz-bomb',
    file: 'gen-npz-bomb.npz',
    format: 'ZIP64 .npz, one deflated entry whose sizes claim 50 GB and whose .npy shape claims 6.25e9 float64',
    write(s) {
      const npy = Buffer.concat([npyHeader('<f8', [SBOMB.claimShape]), Buffer.alloc(64)]);
      s.buf(zipBytes([{ name: 'huge.npy', data: npy, method: 8, claimSize: SBOMB.claimBytes }]));
      return { claimBytes: SBOMB.claimBytes };
    },
  },
];

function main() {
  mkdirSync(OUT, { recursive: true });
  let manifest = { version: GEN_VERSION, files: {} };
  if (existsSync(MANIFEST)) {
    try { const m = JSON.parse(readFileSync(MANIFEST, 'utf8')); if (m.version === GEN_VERSION) manifest = m; } catch { /* rewrite */ }
  }
  const t00 = performance.now();
  const rows = [];
  for (const fx of FIXTURES) {
    if (only && !only.has(fx.name)) continue;
    const path = join(OUT, fx.file);
    if (fx.companion) writeFileSync(join(OUT, fx.companion.file), fx.companion.text);
    const prev = manifest.files[fx.name];
    if (!force && prev && existsSync(path) && statSync(path).size === prev.bytes && hashFile(path) === prev.sha256) {
      rows.push([fx.name, prev.bytes, 'kept', '']);
      continue;
    }
    const t0 = performance.now();
    const sink = new Sink(path);
    const meta = fx.write(sink);
    const { bytes, sha256 } = sink.close();
    manifest.files[fx.name] = { file: fx.file, format: fx.format, bytes, sha256, ...(fx.companion ? { companion: fx.companion.file } : {}), ...meta };
    rows.push([fx.name, bytes, 'written', `${((performance.now() - t0) / 1000).toFixed(1)} s`]);
    writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  // Hostile inputs (small, always rewritten).
  const hdir = join(OUT, 'hostile');
  mkdirSync(hdir, { recursive: true });
  for (const c of hostileWorkspaces()) writeFileSync(join(hdir, `${c.name}.ysplot.json`), c.json);
  writeFileSync(join(hdir, 'traversal.npz'), traversalNpz());
  // N1b-2: the synthetic Keysight/Rigol .bin set (in a folder of its own: .bin in out/ is an RTB data file).
  const kdir = join(OUT, 'keysight');
  mkdirSync(kdir, { recursive: true });
  for (const e of keysightBinSet()) writeFileSync(join(kdir, e.name), keysightBinFile(e));
  // N1d-5: the synthetic Touchstone and R&S VNA CSV set (small, always rewritten; check-touchstone.mjs builds its own).
  const tdir = join(OUT, 'touchstone');
  mkdirSync(tdir, { recursive: true });
  for (const e of [...touchstoneSet(), ...znbCsvSet()]) writeFileSync(join(tdir, e.name), e.text);
  // N1d-4: the synthetic R&S HMC8012 / HMC804x logs (check-hmclog.mjs builds its own).
  const mdir = join(OUT, 'hmc');
  mkdirSync(mdir, { recursive: true });
  for (const e of hmcLogSet()) writeFileSync(join(mdir, e.name), e.text);
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);

  const w = [22, 13, 8];
  console.log(`${'fixture'.padEnd(w[0])}${'bytes'.padStart(w[1])}  ${'action'.padEnd(w[2])} time`);
  for (const [n, b, a, t] of rows) console.log(`${n.padEnd(w[0])}${String(b).padStart(w[1])}  ${a.padEnd(w[2])} ${t}`);
  console.log(`hostile/: ${hostileWorkspaces().length} workspaces and traversal.npz; keysight/: ${keysightBinSet().length} .bin files; touchstone/: ${touchstoneSet().length + znbCsvSet().length} Touchstone and ZNB CSV files; hmc/: ${hmcLogSet().length} HMC logs`);
  console.log(`total ${((performance.now() - t00) / 1000).toFixed(1)} s, into ${OUT}`);
}

main();
