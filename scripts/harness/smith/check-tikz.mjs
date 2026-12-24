// Checks of the TikZ export (step M8.1b, milestones.md "Checks of the LaTeX export"), called from check.mjs.
//
// - Structure, on every preset size × detail × colour mode (27) and 20 random option sets: the emitted TikZ is parsed
//   here (its own small reader) and read back against the figure model: every circle, arc and coordinate to 1e-6 mm,
//   arcs' centres and ends recomputed from the start point, start angle, delta and radius; large arcs (Béziers of
//   their visible part) with their ends on the circle, control points of the exact construction and the curve's
//   middle on the circle; polylines point by point; every stroke's colour, width and dash as figureStyle.ts; marks;
//   every text as a node at its place, rotation, anchor, size and colour. B&w: only black and white defined;
//   greyscale: only greys. Text at the smallest width ≥ 6 pt in the TikZ. `\linewidth`: the unit and the same body.
// - Compile (TeX Live; "skipped: no pdflatex" without it): all 47 standalone documents with pdflatex -halt-on-error,
//   a few at a time, no overfull box or missing character in the log; MediaBox width and height equal the figure's mm
//   to 0.1 mm; the `\linewidth` form inside minipages of 70 and 160 mm scales to them; one document with xelatex and
//   lualatex.
// - Pixels: three presets and a random set with text off, the PDF rendered by pdftoppm and the standalone SVG by Edge
//   (Chrome), both at 600 dpi: the ink of the two pictures in every 5×5 pixels (0.2 mm) is the same to a quarter of
//   full (inkApart; BL226, notes-BL226.md). The share of single pixels that differ is printed, not judged: it is the
//   two renderers' own drawing of thin lines.
// - Timing: the writer on a Full figure at 180 mm with a 10,000-point trace.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import * as importedFigure from '../../../lib/smith/figure.ts';
import * as importedStyle from '../../../lib/smith/figureStyle.ts';
import * as importedSvg from '../../../lib/smith/figureSvg.ts';
import * as importedTikz from '../../../lib/smith/figureTikz.ts';
import * as importedSweep from '../../../lib/smith/sweep.ts';
import * as importedParts from '../../../lib/smith/parts.ts';
import * as importedState from '../../../lib/smith/state.ts';
import * as importedSolve from '../../../lib/smith/solve.ts';
import { checkReadBack, readTikz } from './tikz-read.mjs';
import { retried } from './timing.mjs';

const F = importedFigure.default ?? importedFigure;
const ST = importedStyle.default ?? importedStyle;
const SV = importedSvg.default ?? importedSvg;
const TZ = importedTikz.default ?? importedTikz;
const S = importedSweep.default ?? importedSweep;
const P = importedParts.default ?? importedParts;
const STATE = importedState.default ?? importedState;
const SOLVE = importedSolve.default ?? importedSolve;
const { buildFigure, DETAIL_NAMES, SIZE_PRESETS, MIN_PT, MIN_WIDTH } = F;
const { COLOUR_MODES } = ST;
const { figureSvg } = SV;
const { figureTikz, ARC_MAX_MM, POLY_CHUNK } = TZ;
const { sweepCircuit, Trace, runSweep, defaultBand, markersAt } = S;
const { SERIES_R, SERIES_L, SERIES_C, SHUNT_R, SHUNT_L, SHUNT_C, QUARTER } = P;
const { defaultCircuit } = STATE;
const { solve } = SOLVE;
const TAU = 2 * Math.PI;
const MM_BP = 72 / 25.4;
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };

// ---------------------------------------------------------------------------------------------------------------
// Tools: TeX Live, PDFs, images

function findTex() {
  const exe = process.platform === 'win32' ? '.exe' : '';
  const dirs = [process.env.TEXBIN, ...(process.env.PATH ?? '').split(delimiter), 'C:\\texlive\\2026\\bin\\windows'].filter(Boolean);
  for (const d of dirs) if (existsSync(join(d, `pdflatex${exe}`))) return (name) => join(d, `${name}${exe}`);
  return null;
}

function run(cmd, args, cwd, timeout = 120_000) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => { child.kill(); resolve({ code: -1, stderr: 'timed out' }); }, timeout);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stderr }); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, stderr: String(e) }); });
  });
}

/** Runs jobs a few at a time. */
async function pool(jobs, width) {
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, jobs.length) }, async () => {
    while (next < jobs.length) { const i = next++; out[i] = await jobs[i](); }
  }));
  return out;
}

/** The first page's MediaBox [x0 y0 x1 y1] in bp, from the raw file or its Flate streams (object streams). */
function mediaBox(pdf) {
  const find = (s) => { const m = /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(s); return m ? m.slice(1).map(Number) : null; };
  const raw = pdf.toString('latin1');
  let box = find(raw);
  if (box) return box;
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length, end = raw.indexOf('endstream', start);
    try { box = find(inflateSync(pdf.subarray(start, end)).toString('latin1')); } catch { continue; }
    if (box) return box;
  }
  return null;
}

function readPgm(buf) {
  const m = /^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(buf.subarray(0, 64).toString('latin1'));
  return { w: Number(m[1]), h: Number(m[2]), data: buf.subarray(m[0].length) };
}

/**
 * How many pixels have a k×k neighbourhood (wholly inside the pictures) whose mean grey level differs by more than
 * `level` between the two pictures, and the largest such difference. This is what the pixel check judges: ink that
 * is in one picture and not in the other, or more than about a pixel away. Single pixels do not say that: pdftoppm
 * snaps thin lines to whole pixels and draws them black where the browser spreads them over grey ones, so 0.1–0.7 %
 * of pixels differ by more than 64 with the same geometry (the best fit of one picture on the other is a shift of an
 * eighth of a pixel or none), and that share moves with the renderers' versions (0.395 % at M8.1b, 0.667 % in 2026-12
 * for the column figure). Over 5×5 pixels the three presets differ by 40–51 of 255 at the worst place, while a dot
 * 0.125 mm too large gave 133–178 over about 400 pixels a dot (BL226).
 */
function inkApart(a, b, w, h, k, level) {
  const ring = new Int32Array(k * w), col = new Int32Array(w), limit = level * k * k;
  let count = 0, worst = 0;
  for (let y = 0; y < h; y++) {
    const row = ring.subarray((y % k) * w, (y % k) * w + w), ao = y * a.w, bo = y * b.w;
    for (let x = 0; x < w; x++) col[x] -= row[x];
    let s = 0;
    for (let x = 0; x < w; x++) {
      s += b.data[bo + x] - a.data[ao + x];
      if (x >= k) s -= b.data[bo + x - k] - a.data[ao + x - k];
      row[x] = s;
      col[x] += s;
    }
    if (y >= k - 1) for (let x = k - 1; x < w; x++) { const v = Math.abs(col[x]); if (v > limit) count++; if (v > worst) worst = v; }
  }
  return { count, worst: worst / (k * k) };
}

/** A PNG (8-bit RGB or RGBA, not interlaced) as grey levels. */
function pngGrey(buf) {
  let p = 8, w = 0, h = 0, type = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), kind = buf.toString('latin1', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]; if (data[8] !== 8 || data[12] !== 0) throw new Error('PNG: not 8-bit or interlaced'); }
    else if (kind === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : type === 0 ? 1 : 0;
  if (!bpp) throw new Error(`PNG colour type ${type}`);
  const raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, out = new Uint8Array(w * h);
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = x * bpp;
      out[y * w + x] = bpp === 1 ? cur[o] : Math.round(0.299 * cur[o] + 0.587 * cur[o + 1] + 0.114 * cur[o + 2]);
    }
    [prev, cur] = [cur, prev];
  }
  return { w, h, data: out };
}

// ---------------------------------------------------------------------------------------------------------------

/**
 * Streams with a random set that the read-back once took wrong though the drawing was right (BL709): construction circles
 * through one point (six of them), and a figure with nothing to clip.
 */
const MORE_STREAMS = [28, 31, 33, 35, 39, 40, 54];

/** check.mjs's generator on a seed of its own. */
function streamOf(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function runTikzChecks({ section, ok, random: stream }) {
  const t0 = performance.now();
  let random = stream;
  const pick = (a) => a[Math.floor(random() * a.length)];
  const logU = (lo, hi) => lo * (hi / lo) ** random();
  const stats = { sets: 0, texts: 0, marks: 0, polys: 0, points: 0, circles: 0, arcs: 0, lines: 0, large: 0, worst: 0, kB: 0 };

  function randomCircuit(maxParts) {
    const z0 = pick([50, 50, 75, 100]), f0 = logU(1e6, 1e10), w0 = TAU * f0;
    const count = 1 + Math.floor(random() * maxParts), parts = [];
    for (let k = 0; k < count; k++) {
      const kind = Math.floor(random() * 10), a = logU(0.05, 20);
      switch (kind) {
        case SERIES_R: parts.push({ kind, value: a * z0 }); break;
        case SHUNT_R: parts.push({ kind, value: z0 / a }); break;
        case SERIES_L: parts.push({ kind, value: (a * z0) / w0 }); break;
        case SERIES_C: parts.push({ kind, value: 1 / (w0 * a * z0) }); break;
        case SHUNT_L: parts.push({ kind, value: z0 / (w0 * a) }); break;
        case SHUNT_C: parts.push({ kind, value: a / (w0 * z0) }); break;
        case QUARTER: parts.push({ kind, value: 20 + 100 * random() }); break;
        default: parts.push({ kind, value: 0.02 + 0.96 * random(), zc: 20 + 100 * random() });
      }
    }
    return { z0, f0, loadR: logU(1, 500), loadX: (random() - 0.5) * 600, parts };
  }
  function inputOf(c, points = 401) {
    const sc = sweepCircuit(c), trace = new Trace();
    runSweep(trace, defaultBand(c.f0, 0.5, points), sc);
    const markers = markersAt(sc, [c.f0 * 0.8, c.f0, c.f0 * 1.2]);
    let solveResult = null;
    if (c.parts.length >= 2) {
      const unknowns = [{ part: 0, param: 'value' }, { part: 1, param: 'value' }], goal = { kind: 'point' };
      try { solveResult = solve({ ...c, ask: { unknowns, goal } }, unknowns, goal); } catch { solveResult = null; }
      c = { ...c, ask: { unknowns, goal } };
    }
    return { circuit: c, trace, markers, solve: solveResult };
  }

  // The 27 presets on the start circuit (with a solve) and 20 random sets.
  const start = inputOf(defaultCircuit());
  const sets = [];
  for (const [size, width] of Object.entries(SIZE_PRESETS)) for (const detail of DETAIL_NAMES) for (const colour of COLOUR_MODES) {
    sets.push({ name: `${size} ${detail} ${colour}`, input: start, options: { width, detail, colour } });
  }
  const randomSet = (name) => {
    const input = random() < 0.15 ? { circuit: null } : inputOf(randomCircuit(8), 101 + Math.floor(random() * 500));
    const detail = { preset: pick(DETAIL_NAMES) };
    for (const k of ['gridLabels', 'scales', 'path', 'nodes', 'nodeLabels', 'loci', 'goal', 'construction', 'solutions', 'trace', 'markers', 'legend']) if (random() < 0.4) detail[k] = random() < 0.5;
    if (random() < 0.5) detail.density = pick(['coarse', 'normal', 'fine']);
    if (random() < 0.5) detail.grid = pick(['z', 'y', 'zy']);
    let view = null;
    if (random() < 0.4) { const cx = random() * 1.6 - 0.8, cy = random() * 1.6 - 0.8, h = logU(0.02, 0.8), a = 0.5 + random(); view = { x0: cx - h * a, x1: cx + h * a, y0: cy - h, y1: cy + h }; }
    const options = { width: logU(40, 300), detail, colour: pick(COLOUR_MODES), fontPt: random() < 0.3 ? 6 + 4 * random() : undefined, view };
    return { name, input, options };
  };
  for (let i = 0; i < 20; i++) sets.push(randomSet(`random set ${i}`));
  // Read back only, without a compile: the sets of the other streams.
  const more = [];
  for (const seed of MORE_STREAMS) { random = streamOf(seed); for (let i = 0; i < 20; i++) more.push(randomSet(`stream ${seed} set ${i}`)); }
  random = stream;

  // ---------------------------------------------------------------------------------------------------------------
  section('tikz read-back');
  for (const set of [...sets, ...more]) {
    let fig, tikz;
    try { fig = buildFigure(set.input, set.options); tikz = figureTikz(fig); } catch (e) { ok(false, `${set.name}: ${e.stack}`); continue; }
    set.fig = fig; set.tikz = tikz;
    stats.sets++;
    const t = checkReadBack(fig, tikz.picture, set.name, ok, stats);
    ok(t.unit === '1mm' && t.unitY === '1mm', `${set.name}: unit ${t.unit}, ${t.unitY}`);
    ok(tikz.document.includes(tikz.picture.trimEnd()) && /\\documentclass\[tikz, border=0pt\]\{standalone\}/.test(tikz.document), `${set.name}: the document holds the picture`);
    ok(!/[^\x00-\x7e]/.test(tikz.document), `${set.name}: the TikZ is ASCII`);
    ok(!/\\usetikzlibrary|\\usepackage\{(?!tikz\})/.test(tikz.document), `${set.name}: no library or other package`);
    const values = [...t.colours.values()];
    if (fig.colour === 'bw') ok(values.every((c) => c === '#000000' || c === '#ffffff'), `${set.name}: b&w colours ${values.join(' ')}`);
    if (fig.colour === 'grey') ok(values.every((c) => c.slice(1, 3) === c.slice(3, 5) && c.slice(3, 5) === c.slice(5, 7)), `${set.name}: greyscale colours ${values.join(' ')}`);
    // digits: 1e-6 mm, but 1e-7 for an arc's start and a Bézier's points ("(x,y) arc[", "(x,y) ..", "controls (x,y)",
    // "and (x,y)", ".. (x,y)")
    const src = tikz.picture;
    const over = [...src.matchAll(/\((-?\d+(?:\.(\d+))?),(-?\d+(?:\.(\d+))?)\)/g)].filter((m) => {
      const d = Math.max((m[2] ?? '').length, (m[4] ?? '').length);
      if (d <= 6) return false;
      const before = src.slice(Math.max(0, m.index - 9), m.index), after = src.slice(m.index + m[0].length, m.index + m[0].length + 5);
      return d > 7 || !(after === ' arc[' || after.startsWith(' ..') || /(controls |and |\.\. )$/.test(before));
    });
    ok(over.length === 0, `${set.name}: ${over.length} coordinates with more decimals than 1e-6 mm (1e-7 on arcs), as ${over[0]?.[0]}`);
  }

  section('tikz text and linewidth');
  for (const detail of DETAIL_NAMES) for (const colour of COLOUR_MODES) {
    const fig = buildFigure(start, { width: MIN_WIDTH, detail, colour }), t = readTikz(figureTikz(fig).picture);
    const texts = fig.prims.filter((p) => p.type === 'text'), nodes = t.items.filter((i) => i.kind === 'node');
    ok(texts.length > 0 && texts.every((p) => p.pt >= MIN_PT), `${MIN_WIDTH} mm ${detail} ${colour}: model text ≥ ${MIN_PT} pt`);
    ok(nodes.length === texts.length && nodes.every((n, i) => t.styles.get(n.style).size >= MIN_PT && t.styles.get(n.style).size === Number(texts[i].pt.toFixed(6))),
      `${MIN_WIDTH} mm ${detail} ${colour}: ${nodes.length} nodes for ${texts.length} texts, each at its size ≥ ${MIN_PT} pt`);
  }
  const lineSets = [];
  for (const W of [160, 120]) {
    const fixed = buildFigure(start, { width: W, detail: 'full' }), lw = buildFigure(start, { width: W, linewidth: true, detail: 'full' });
    const a = figureTikz(fixed).picture, b = figureTikz(lw).picture, tb = readTikz(b);
    ok(tb.unit === `\\linewidth/${W}` && tb.unitY === `\\linewidth/${W}`, `\\linewidth at ${W}: unit ${tb.unit}`);
    const bodyOf = (s) => s.slice(s.indexOf('\n  sk') + 1);
    ok(bodyOf(a) === bodyOf(b), `\\linewidth at ${W}: the same styles and body as ${W} mm`);
    ok(/\\begin\{minipage\}\{\d+(\.\d+)?mm\}\\noindent/.test(figureTikz(lw).document), `\\linewidth at ${W}: its document sets \\linewidth`);
    lineSets.push({ W, fig: lw, tikz: figureTikz(lw) });
  }
  // text off: no nodes, the rest unchanged
  {
    const fig = buildFigure(start, { width: 88, detail: 'full' }), on = figureTikz(fig).picture, off = figureTikz(fig, { text: false }).picture;
    ok(on.includes('\\node') && !off.includes('\\node'), 'text off: no nodes');
    checkReadBack({ ...fig, prims: fig.prims.filter((p) => p.type !== 'text') }, off, 'text off', ok, stats);
  }

  // timing of the writer
  section('tikz timing');
  {
    const c = defaultCircuit(), sc = sweepCircuit(c), trace = new Trace();
    runSweep(trace, { start: c.f0 * 0.2, stop: c.f0 * 5, points: 10_000, log: true }, sc, null);
    const fig = buildFigure({ circuit: c, trace, markers: markersAt(sc, [c.f0]), solve: start.solve }, { width: 180, detail: 'full' });
    let out;
    const m = retried(() => { const t = []; for (let i = 0; i < 15; i++) { const a = performance.now(); out = figureTikz(fig); t.push(performance.now() - a); } return median(t); }, (v) => v <= 30);
    ok(m.value <= 30, `TikZ of a Full figure at 180 mm with a 10,000-point trace: ${m.value.toFixed(2)} ms (≤ 30)${m.note}`);
    stats.writeMs = m.value; stats.kB = out.document.length / 1024;
    const t = readTikz(out.picture);
    const longest = Math.max(...t.items.filter((i) => i.kind === 'sub').map((i) => i.sub.segs.length));
    ok(longest < POLY_CHUNK, `the trace is split: longest subpath ${longest} segments`);
    stats.bigFig = { fig, tikz: out };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Compiles
  const tex = process.env.SMITH_NO_TEX ? null : findTex();
  section('tikz compile');
  if (!tex) {
    console.log('tikz compile: skipped: no pdflatex');
    console.log(`tikz: ${stats.sets} sets read back (worst ${stats.worst.toExponential(1)} mm), ${stats.texts} texts, ${stats.marks} marks, ${stats.arcs} arcs, ${stats.circles} circles, ${stats.large} large-arc pieces, ${stats.points} trace points; writer ${stats.writeMs.toFixed(2)} ms (${stats.kB.toFixed(0)} kB)`);
    return;
  }
  const keep = process.env.SMITH_TIKZ_OUT;
  const root = keep ? (mkdirSync(keep, { recursive: true }), keep) : mkdtempSync(join(tmpdir(), 'smith-tikz-'));
  const tc = performance.now();
  try {
    const jobs = [];
    const job = (name, source, engine = 'pdflatex', render = false) => {
      const dir = join(root, name.replace(/[^\w-]+/g, '_'));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'f.tex'), source);
      const entry = { name, dir, engine, render };
      jobs.push(async () => {
        const r = await run(tex(engine), ['-halt-on-error', '-interaction=nonstopmode', '-no-shell-escape', 'f.tex'], dir);
        entry.code = r.code;
        entry.log = existsSync(join(dir, 'f.log')) ? readFileSync(join(dir, 'f.log'), 'latin1') : '';
        entry.pdf = existsSync(join(dir, 'f.pdf')) ? readFileSync(join(dir, 'f.pdf')) : null;
        if (render && entry.pdf) {
          const rr = await run(tex('pdftoppm'), ['-r', '600', '-gray', '-singlefile', 'f.pdf', 'page'], dir);
          entry.pgm = rr.code === 0 && existsSync(join(dir, 'page.pgm')) ? readPgm(readFileSync(join(dir, 'page.pgm'))) : null;
        }
        return entry;
      });
      return entry;
    };
    const entries = sets.filter((s) => s.tikz).map((s) => ({ set: s, e: job(s.name, s.tikz.document) }));
    // \linewidth inside minipages, and the linewidth form's own document
    const lw = lineSets[0];
    const minipage = (mm) => `\\RequirePackage{fix-cm}\n\\documentclass[border=0pt]{standalone}\n\\usepackage{tikz}\n\\begin{document}\n\\begin{minipage}{${mm}mm}\\noindent\n${lw.tikz.picture.trimEnd()}\n\\end{minipage}\n\\end{document}\n`;
    const mini = [70, 160].map((mm) => ({ mm, e: job(`minipage ${mm}`, minipage(mm)) }));
    const ownLw = lineSets.map((l) => ({ l, e: job(`linewidth doc ${l.W}`, l.tikz.document) }));
    // other engines
    const full = sets.find((s) => s.name === 'text full colour');
    const engines = ['xelatex', 'lualatex'].map((engine) => ({ engine, e: job(`${engine} full`, full.tikz.document, engine) }));
    // the 10,000-point trace
    const big = job('trace 10000', stats.bigFig.tikz.document);
    // pixels: text off
    // Three presets and the first random set whose arcs pgf draws to within half a pixel. pgf makes an arc of one
    // Bézier curve for every quarter turn and one for the rest; a curve over the angle t is off by up to
    // (2/27)·sin⁶(t/4)/cos²(t/4) of the radius: 2.7e-4 for a quarter turn, which is over a pixel at 600 dpi from a
    // radius of 157 mm (a zoomed view with much of a large circle in it; figureTikz.ts writes its own curves only
    // above ARC_MAX_MM). Such a set would be judged on pgf, not on the export (notes-BL226.md, "Left").
    const pgfPx = (fig) => {
      let worst = 0;
      for (const p of fig.prims) {
        if ((p.type !== 'circle' && p.type !== 'arc') || p.r > ARC_MAX_MM) continue;
        const t = p.type === 'circle' ? Math.PI / 2 : Math.min(Math.PI / 2, Math.abs(p.sweep));
        worst = Math.max(worst, (2 / 27) * Math.sin(t / 4) ** 6 / Math.cos(t / 4) ** 2 * p.r);
      }
      return worst * (600 / 25.4);
    };
    const anySet = sets.find((s) => s.name.startsWith('random set') && s.fig && pgfPx(s.fig) < 0.5);
    const pixelNames = ['column minimal bw', 'text standard colour', 'page full grey', anySet?.name];
    const pixel = pixelNames.map((n) => sets.find((s) => s.name === n)).filter((s) => s?.fig)
      .map((s) => ({ s, e: job(`pixels ${s.name}`, figureTikz(s.fig, { text: false }).document, 'pdflatex', true) }));
    await pool(jobs, Math.max(2, Math.min(8, cpus().length >> 1)));
    stats.compileS = (performance.now() - tc) / 1000;
    stats.compiles = jobs.length;

    const logOk = (e) => {
      const bad = [];
      if (e.code !== 0) bad.push(`exit ${e.code}: ${(/^! .*$/m.exec(e.log) ?? [''])[0]}`);
      if (/Overfull \\[hv]box/.test(e.log)) bad.push((/Overfull \\[hv]box.*$/m.exec(e.log))[0]);
      if (/Missing character/.test(e.log)) bad.push((/Missing character.*$/m.exec(e.log))[0]);
      if (/Font Warning|Size substitutions/.test(e.log)) bad.push('font size substitution');
      return bad;
    };
    const sizeOk = (e, w, h, what) => {
      const box = e.pdf ? mediaBox(e.pdf) : null;
      if (!box) { ok(false, `${what}: no MediaBox`); return; }
      const bw = (box[2] - box[0]) / MM_BP, bh = (box[3] - box[1]) / MM_BP;
      ok(Math.abs(bw - w) <= 0.1 && Math.abs(bh - h) <= 0.1, `${what}: MediaBox ${bw.toFixed(3)} × ${bh.toFixed(3)} mm, wanted ${w.toFixed(3)} × ${h.toFixed(3)}`);
      stats.sizeWorst = Math.max(stats.sizeWorst ?? 0, Math.abs(bw - w), Math.abs(bh - h));
    };
    for (const { set, e } of entries) {
      const bad = logOk(e);
      ok(bad.length === 0, `${set.name} with pdflatex: ${bad.join('; ')}`);
      sizeOk(e, set.fig.width, set.fig.box.y1 - set.fig.box.y0, set.name);
    }
    const H = lw.fig.box.y1 - lw.fig.box.y0;
    for (const { mm, e } of mini) {
      const bad = logOk(e);
      ok(bad.length === 0, `\\linewidth picture in a ${mm} mm minipage: ${bad.join('; ')}`);
      sizeOk(e, mm, (H * mm) / lw.W, `\\linewidth picture in a ${mm} mm minipage`);
    }
    for (const { l, e } of ownLw) {
      ok(logOk(e).length === 0, `\\linewidth document (${l.W} mm): ${logOk(e).join('; ')}`);
      sizeOk(e, l.W, l.fig.box.y1 - l.fig.box.y0, `\\linewidth document (${l.W} mm)`);
    }
    for (const { engine, e } of engines) {
      const bad = logOk(e);
      ok(bad.length === 0, `${engine}: ${bad.join('; ')}`);
      sizeOk(e, full.fig.width, full.fig.box.y1 - full.fig.box.y0, engine);
    }
    ok(logOk(big).length === 0, `a Full figure with a 10,000-point trace: ${logOk(big).join('; ')}`);

    // ---------------------------------------------------------------------------------------------------------------
    section('tikz pixels');
    let browser = null;
    try {
      const { chromium } = await import('playwright-core');
      const { launchEdge } = await import('./edge.mjs');
      browser = await launchEdge(chromium);
    } catch { browser = null; }
    if (!browser) console.log('tikz pixels: skipped: no Edge or Chrome');
    else {
      try {
        const page = await browser.newPage({ deviceScaleFactor: 1 });
        stats.pixels = [];
        for (const { s, e } of pixel) {
          const fig = s.fig, pgm = e.pgm;
          ok(e.code === 0 && pgm, `${s.name}: compiled and rendered by pdftoppm`);
          if (!pgm) continue;
          const wpx = (fig.width / 25.4) * 600, hpx = ((fig.box.y1 - fig.box.y0) / 25.4) * 600;
          const svg = figureSvg(fig, { id: 'px' }).replace(/<text[^>]*>[^<]*<\/text>/g, '')
            .replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${wpx}" height="${hpx}" style="display:block"`);
          await page.setViewportSize({ width: Math.ceil(wpx), height: Math.ceil(hpx) });
          await page.setContent(`<!doctype html><html><body style="margin:0;background:#fff">${svg}</body></html>`);
          const shot = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: Math.ceil(wpx), height: Math.ceil(hpx) } });
          if (keep) writeFileSync(join(e.dir, 'browser.png'), shot);
          const png = pngGrey(shot);
          const w = Math.min(png.w, pgm.w), h = Math.min(png.h, pgm.h);
          ok(Math.abs(png.w - pgm.w) <= 1 && Math.abs(png.h - pgm.h) <= 1, `${s.name}: image sizes ${png.w}×${png.h} and ${pgm.w}×${pgm.h}`);
          let differ = 0, count = 0;
          for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
            count++;
            if (Math.abs(png.data[y * png.w + x] - pgm.data[y * pgm.w + x]) > 64) differ++;
          }
          const share = (100 * differ) / count;
          // At most 50 such pixels: fewer than one mark drawn 0.1 mm too large or 2 mm of the thinnest line missing.
          const apart = inkApart(pgm, png, w, h, 5, 64);
          stats.pixels.push(`${s.name} ${apart.count} px apart (worst ${apart.worst.toFixed(0)} of 255; ${share.toFixed(3)} % of single pixels)`);
          ok(apart.count <= 50, `${s.name}: ${apart.count} pixels where the ink within 5×5 pixels differs by more than 64 of 255 between pdftoppm and the browser (worst ${apart.worst.toFixed(0)}; at most 50). Look at both: SMITH_TIKZ_OUT=<folder> keeps page.pgm and browser.png`);
        }
        // The three presets always; the random one is left out, and said so, when pgf's arcs are too far off in all.
        ok(pixel.length === (anySet ? 4 : 3), `${pixel.length} of ${anySet ? 4 : 3} pictures compared`);
        if (!anySet) stats.pixels.push('no random set compared: pgf draws the arcs of every one more than half a pixel off');
        await page.close();
      } finally { await browser.close(); }
    }
  } finally {
    if (!keep) rmSync(root, { recursive: true, force: true });
  }
  console.log(`tikz: ${stats.sets} sets read back (worst ${stats.worst.toExponential(1)} mm), ${stats.texts} texts, ${stats.marks} marks, ${stats.arcs} arcs, ${stats.circles} circles, ${stats.large} large-arc pieces, ${stats.points} trace points; writer ${stats.writeMs.toFixed(2)} ms (${stats.kB.toFixed(0)} kB); ${stats.compiles} compiles in ${stats.compileS.toFixed(1)} s, MediaBox within ${(stats.sizeWorst ?? 0).toFixed(4)} mm; pixels: ${(stats.pixels ?? []).join(', ')}; ${((performance.now() - t0) / 1000).toFixed(1)} s in all`);
}
