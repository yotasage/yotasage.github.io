// The read-back of the Smith chart's TikZ for check-tikz.mjs: a reader of what figureTikz.ts writes, and its items
// against the figure model, prim by prim in order. A large circle or arc is written as its pieces inside the visible
// disc; how many there are and how much of the circle they cover is worked out here from the two circles' crossings, so
// that a piece that is missing is found, and a piece of the next circle is not taken for this one's: circles of a
// construction may pass through one point (BL709).

import * as importedStyle from '../../../lib/smith/figureStyle.ts';
import * as importedTikz from '../../../lib/smith/figureTikz.ts';

const ST = importedStyle.default ?? importedStyle;
const TZ = importedTikz.default ?? importedTikz;
const { strokeOf, inkOf, ROLE_NAMES } = ST;
const { texLabel, ARC_MAX_MM, VISIBLE_PAD, POLY_CHUNK } = TZ;
const TAU = 2 * Math.PI;
const TOL = 1e-6;               // mm: the read-back
const TOL_COVER = 1e-3;         // mm along a large arc: what its pieces cover

// ---------------------------------------------------------------------------------------------------------------
// A reader of the TikZ figureTikz.ts writes (written here from TikZ's syntax, not from the writer).

const NUM = '(-?\\d+(?:\\.\\d+)?)';
const STATEMENT = new RegExp('\\\\begin\\{scope\\}|\\\\end\\{scope\\}|\\\\(useasboundingbox|clip|filldraw|draw|fill|node)(?:\\[([^\\]]*)\\])?([^;]*);', 'g');
const PATH_TOKEN = new RegExp(`\\(${NUM},${NUM}\\)|circle\\[radius=${NUM}\\]|arc\\[start angle=${NUM}, delta angle=${NUM}, radius=${NUM}\\]|--|\\.\\. controls|and|\\.\\.|cycle|(\\S+)`, 'g');

function readStyle(def) {
  const out = { draw: null, fill: null, text: null, width: null, dash: [], size: null, height: null, depth: null };
  const m = (re) => { const r = re.exec(def); return r ? r[1] : null; };
  out.draw = m(/draw=(\w+)/); out.fill = m(/fill=(\w+)/); out.text = m(/text=(\w+)/);
  const w = m(/line width=([\d.]+)mm/); out.width = w === null ? null : Number(w);
  const d = m(/dash pattern=([^,}]*)/);
  if (d) for (const x of d.matchAll(/(?:on|off) ([\d.]+)mm/g)) out.dash.push(Number(x[1]));
  const f = /\\fontsize\{([\d.]+)\}\{([\d.]+)\}/.exec(def);
  if (f) out.size = Number(f[1]);
  const h = m(/text height=([\d.]+)pt/); out.height = h === null ? null : Number(h);
  const dp = m(/text depth=([\d.]+)pt/); out.depth = dp === null ? null : Number(dp);
  return out;
}

/** Parses a path's text into subpaths: { x, y, segs: [{ t: 'line'|'arc'|'bez', … }], circle, closed }. */
function readPath(text) {
  const subs = [];
  let cur = null, op = null, cs = [], bad = null;
  for (const m of text.matchAll(PATH_TOKEN)) {
    if (m[1] !== undefined) {
      const x = Number(m[1]), y = Number(m[2]);
      if (op === '--') { cur.segs.push({ t: 'line', x, y }); cur.ex = x; cur.ey = y; op = null; }
      else if (op === 'controls' || op === 'and') cs.push([x, y]);
      else if (op === '..') { cur.segs.push({ t: 'bez', c1: cs[0], c2: cs[1], x, y, x0: cur.ex, y0: cur.ey }); cur.ex = x; cur.ey = y; cs = []; op = null; }
      else { cur = { x, y, ex: x, ey: y, segs: [], circle: null, closed: false }; subs.push(cur); }
    } else if (m[3] !== undefined) cur.circle = Number(m[3]);
    else if (m[4] !== undefined) {
      const a = Number(m[4]) * Math.PI / 180, d = Number(m[5]) * Math.PI / 180, r = Number(m[6]);
      const cx = cur.ex - r * Math.cos(a), cy = cur.ey - r * Math.sin(a);
      const ex = cx + r * Math.cos(a + d), ey = cy + r * Math.sin(a + d);
      cur.segs.push({ t: 'arc', a, d, r, cx, cy, x: ex, y: ey, x0: cur.ex, y0: cur.ey }); cur.ex = ex; cur.ey = ey;
    } else if (m[0] === '--') op = '--';
    else if (m[0] === '.. controls') op = 'controls';
    else if (m[0] === 'and') op = 'and';
    else if (m[0] === '..') op = '..';
    else if (m[0] === 'cycle') { cur.closed = true; op = null; }
    else bad = m[0];
  }
  return { subs, bad };
}

/** The picture read: colours, styles, unit, bounding box, and the items in order (subpaths, marks, nodes). */
export function readTikz(src) {
  const colours = new Map();
  for (const m of src.matchAll(/\\definecolor\{(\w+)\}\{HTML\}\{([0-9A-F]{6})\}%/g)) colours.set(m[1], `#${m[2].toLowerCase()}`);
  const styles = new Map();
  for (const m of src.matchAll(/^ {2}(\w+)\/\.style=\{(.*)\}(?:,|\])$/gm)) styles.set(m[1], readStyle(m[2]));
  const head = /\\begin\{tikzpicture\}\[x=([^,]+), y=([^,]+),/.exec(src);
  const body = src.slice(src.indexOf('\\useasboundingbox'));
  const items = [];
  let box = null, boxClip = null, clipR = null, depth = 0;
  const problems = [];
  const clips = [];
  for (const m of body.matchAll(STATEMENT)) {
    if (m[0] === '\\begin{scope}') { depth++; clips.push(null); continue; }
    if (m[0] === '\\end{scope}') { depth--; clips.pop(); continue; }
    const cmd = m[1], opts = (m[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean), rest = m[3];
    if (cmd === 'node') {
      const t = /^ at \(([-\d.]+),([-\d.]+)\) \{(.*)\}$/.exec(rest);
      if (!t) { problems.push(`node "${rest}"`); continue; }
      const o = { style: opts[0], anchor: 'center', rotate: 0 };
      for (const s of opts.slice(1)) { const [k, v] = s.split('='); if (k === 'anchor') o.anchor = v; else if (k === 'rotate') o.rotate = Number(v); else problems.push(`node option ${s}`); }
      items.push({ kind: 'node', ...o, x: Number(t[1]), y: Number(t[2]), text: t[3], clip: clips.includes('disk') });
      continue;
    }
    const rect = /^ \(([-\d.]+),([-\d.]+)\) rectangle \(([-\d.]+),([-\d.]+)\)$/.exec(rest);
    if (rect) {
      const r = { x0: Number(rect[1]), y0: Number(rect[2]), x1: Number(rect[3]), y1: Number(rect[4]) };
      if (cmd === 'useasboundingbox') box = r;
      else if (cmd === 'clip') { clips[clips.length - 1] = 'box'; boxClip = r; }
      else problems.push(`${cmd} rectangle`);
      continue;
    }
    const path = readPath(rest);
    if (path.bad) problems.push(`path token "${path.bad}"`);
    if (cmd === 'useasboundingbox' || cmd === 'clip') {
      const s = path.subs[0];
      if (cmd === 'clip' && s && s.circle !== null && s.x === 0 && s.y === 0) { clips[clips.length - 1] = 'disk'; clipR = s.circle; }
      else problems.push(`${cmd}${rest}`);
      continue;
    }
    if (opts.length !== 1) problems.push(`${cmd} options ${opts.join(',')}`);
    const clip = clips.includes('disk');
    if (opts[0]?.startsWith('mk')) items.push({ kind: 'mark', cmd, style: opts[0], subs: path.subs, clip });
    else for (const sub of path.subs) items.push({ kind: 'sub', cmd, style: opts[0], sub, clip, statement: rest });
  }
  return { colours, styles, unit: head ? head[1] : null, unitY: head ? head[2] : null, box, boxClip, items, problems, depth, clipR };
}

// ---------------------------------------------------------------------------------------------------------------
// The read-back against the model

const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/**
 * The parts of a large circle or arc inside the disc of radius rho about the origin: how many, and the angle they cover
 * in all. From where the two circles cross; between two crossings the middle says whether the part is inside.
 */
function visibleParts(p, rho, isArc) {
  const d = Math.hypot(p.cx, p.cy), a = d > 0 ? (rho * rho + (d - p.r) * (d + p.r)) / (2 * d) : Infinity;
  if (!(Math.abs(a) < rho)) return d + p.r <= rho ? { count: 1, angle: isArc ? Math.abs(p.sweep) : TAU } : { count: 0, angle: 0 };
  const h = Math.sqrt((rho - a) * (rho + a)), ux = p.cx / d, uy = p.cy / d;
  const cross = [-1, 1].map((q) => Math.atan2(a * uy + q * h * ux - p.cy, a * ux - q * h * uy - p.cx));
  const lo = isArc ? Math.min(p.start, p.start + p.sweep) : Math.min(...cross), hi = isArc ? Math.max(p.start, p.start + p.sweep) : lo + TAU;
  const at = [lo, hi];
  for (const c of cross) for (let v = c + Math.ceil((lo - c) / TAU) * TAU; v < hi; v += TAU) if (v > lo) at.push(v);
  at.sort((x, y) => x - y);
  let count = 0, angle = 0;
  for (let i = 1; i < at.length; i++) {
    const m = (at[i - 1] + at[i]) / 2;
    if (at[i] > at[i - 1] && Math.hypot(p.cx + p.r * Math.cos(m), p.cy + p.r * Math.sin(m)) < rho) { count++; angle += at[i] - at[i - 1]; }
  }
  return { count, angle };
}

export function checkReadBack(fig, src, what, ok, stats) {
  const t = readTikz(src), errs = [];
  const err = (s) => { if (errs.length < 6) errs.push(s); };
  if (t.problems.length) err(`unread: ${t.problems.slice(0, 3).join('; ')}`);
  if (t.depth !== 0) err(`scopes unbalanced (${t.depth})`);
  const b = fig.box;
  if (!t.boxClip || Math.max(Math.abs(t.boxClip.x0 - b.x0), Math.abs(t.boxClip.y0 - b.y0), Math.abs(t.boxClip.x1 - b.x1), Math.abs(t.boxClip.y1 - b.y1)) > TOL) err('box clip');
  if (!t.box || Math.max(Math.abs(t.box.x0 - b.x0), Math.abs(t.box.y0 - b.y0), Math.abs(t.box.x1 - b.x1), Math.abs(t.box.y1 - b.y1)) > TOL) err('bounding box');
  // The chart's circle clips what asks for it; a figure with nothing of that kind has no clip.
  if (fig.prims.some((p) => p.clip) ? !(Math.abs(t.clipR - fig.clipR) <= TOL) : t.clipR !== null) err(`clip radius ${t.clipR}`);
  const colourOf = (name) => t.colours.get(name);
  const sameStroke = (st, s) => st && colourOf(st.draw) === s.colour && Math.abs(st.width - s.width) <= TOL
    && st.dash.length === s.dash.length && st.dash.every((v, i) => Math.abs(v - s.dash[i]) <= TOL);
  const boxRho = Math.max(Math.hypot(b.x0, b.y0), Math.hypot(b.x1, b.y0), Math.hypot(b.x0, b.y1), Math.hypot(b.x1, b.y1)) + VISIBLE_PAD;
  const items = t.items;
  let k = 0, worst = 0;
  const near = (a, e, scale = 1) => { const d = Math.abs(a - e); worst = Math.max(worst, d / scale); return d <= TOL * scale; };
  /** A Bézier on the circle: ends on it, control points of the construction, its middle on the circle. */
  const bezOk = (s, cx, cy, r) => {
    const a0 = Math.atan2(s.y0 - cy, s.x0 - cx), a1 = Math.atan2(s.y - cy, s.x - cx), d = angDiff(a1, a0);
    if (Math.abs(d) > Math.PI / 2 + 1e-9) return 'piece over a quarter turn';
    const kk = (4 / 3) * Math.tan(d / 4) * r;
    const p1 = [s.x0 - kk * Math.sin(a0), s.y0 + kk * Math.cos(a0)], p2 = [s.x + kk * Math.sin(a1), s.y - kk * Math.cos(a1)];
    if (!near(Math.hypot(s.x0 - cx, s.y0 - cy), r) || !near(Math.hypot(s.x - cx, s.y - cy), r)) return 'end off the circle';
    if (Math.hypot(p1[0] - s.c1[0], p1[1] - s.c1[1]) > 2 * TOL || Math.hypot(p2[0] - s.c2[0], p2[1] - s.c2[1]) > 2 * TOL) return 'control points';
    const mx = (s.x0 + 3 * s.c1[0] + 3 * s.c2[0] + s.x) / 8, my = (s.y0 + 3 * s.c1[1] + 3 * s.c2[1] + s.y) / 8;
    if (!near(Math.hypot(mx - cx, my - cy), r)) return 'middle off the circle';
    return null;
  };
  /** Reads the subpaths of a large circle or arc: as many as it has parts in the visible disc. */
  const large = (p, s, isArc) => {
    const rho = p.clip ? fig.clipR + VISIBLE_PAD : boxRho, want = visibleParts(p, rho, isArc), name = `${ROLE_NAMES[p.role]} large arc r ${p.r.toFixed(0)}`;
    const lo = isArc ? Math.min(p.start, p.start + p.sweep) : -Infinity, hi = isArc ? Math.max(p.start, p.start + p.sweep) : Infinity;
    const inRange = (x, y) => {
      if (!isArc) return true;
      const a = Math.atan2(y - p.cy, x - p.cx);
      for (let q = Math.floor((lo - a) / TAU) - 1; q <= Math.ceil((hi - a) / TAU) + 1; q++) { const v = a + q * TAU, e = 2e-9 + 2e-6 / p.r; if (v >= lo - e && v <= hi + e) return true; }
      return false;
    };
    const atEnd = (x, y) => (isArc && (Math.hypot(x - p.x0, y - p.y0) <= TOL || Math.hypot(x - p.x1, y - p.y1) <= TOL)) || Math.hypot(x, y) >= rho - 1e-6;
    let covered = 0;
    for (let n = 0; n < want.count; n++) {
      const it = items[k];
      if (!it || it.kind !== 'sub' || it.clip !== p.clip || !sameStroke(t.styles.get(it.style), s)) { err(`${name}: ${n} of ${want.count} pieces`); return; }
      const sub = it.sub;
      k++;
      if (sub.circle !== null) {
        if (isArc || Math.max(Math.abs(sub.x - p.cx), Math.abs(sub.y - p.cy), Math.abs(sub.circle - p.r)) > TOL) err(`${name}: another circle`);
        covered = TAU;
        continue;
      }
      if (!sub.segs.length || !near(Math.hypot(sub.x - p.cx, sub.y - p.cy), p.r)) err(`${name}: starts off the circle`);
      let x0 = sub.x, y0 = sub.y;
      for (const g of sub.segs) {
        if (g.t === 'bez') { const e = bezOk(g, p.cx, p.cy, p.r); if (e) err(`${name}: ${e}`); }
        else if (g.t === 'line') { if (!near(Math.hypot(g.x - p.cx, g.y - p.cy), p.r)) err(`${name}: flat piece off the circle`); }
        else err(`${name}: as an arc`);
        if (!inRange(g.x, g.y)) err(`${name}: piece outside the arc`);
        covered += Math.abs(angDiff(Math.atan2(g.y - p.cy, g.x - p.cx), Math.atan2(y0 - p.cy, x0 - p.cx)));
        x0 = g.x; y0 = g.y;
      }
      if (!atEnd(sub.x, sub.y) || !atEnd(sub.ex, sub.ey)) err(`${name}: a piece ends inside the visible disc`);
      stats.large++;
    }
    if (Math.abs(covered - want.angle) * p.r > TOL_COVER) err(`${name}: covers ${covered} rad of ${want.angle}`);
  };
  for (const [pi, p] of fig.prims.entries()) {
    const it = items[k];
    if (p.type === 'text') {
      if (!it || it.kind !== 'node') { err(`prim ${pi}: text "${p.text}" missing`); continue; }
      k++;
      const st = t.styles.get(it.style);
      if (!near(it.x, p.x) || !near(it.y, p.y)) err(`text "${p.text}" at (${it.x}, ${it.y}), wanted (${p.x}, ${p.y})`);
      if (Math.abs(it.rotate - p.rotate) > 1e-6) err(`text "${p.text}" rotated ${it.rotate}, wanted ${p.rotate}`);
      if (it.anchor !== (p.anchor === 'start' ? 'west' : 'center')) err(`text "${p.text}" anchor ${it.anchor}`);
      if (!st || st.size !== Number(p.pt.toFixed(6)) || Math.abs(st.height - 0.7 * p.pt) > TOL || st.depth !== 0) err(`text "${p.text}" size ${st?.size}, wanted ${p.pt}`);
      if (!st || colourOf(st.text) !== inkOf(fig.colour, p.role, p.sub)) err(`text "${p.text}" colour`);
      if (it.text !== texLabel(p.text) || /[^\x20-\x7e]/.test(it.text)) err(`text "${p.text}" written "${it.text}"`);
      if (it.clip) err(`text "${p.text}" clipped to the disk`);
      stats.texts++;
      continue;
    }
    const s = strokeOf(fig.colour, p.role, p.sub, p.index);
    if (p.type === 'mark') {
      const h = p.size / 2, need = p.shape === 'target' ? 2 : 1, got = items.slice(k, k + need);
      k += need;
      if (got.length < need || got.some((g) => g.kind !== 'mark')) { err(`prim ${pi}: ${p.shape} mark missing`); continue; }
      // Each statement's style paints what the shape paints in figureSvg.ts and no more: a style with `draw` makes
      // \fill stroke the outline too, one with `fill` makes \draw fill the inside (BL226: dots larger by the line
      // width, a target's ring a solid disc).
      const st = t.styles.get(got[0].style), st2 = got[1] ? t.styles.get(got[1].style) : null;
      const fills = (x, hex) => !!x && x.draw === null && x.width === null && colourOf(x.fill) === hex;
      const draws = (x, width) => !!x && x.fill === null && colourOf(x.draw) === s.colour && Math.abs(x.width - width) <= TOL && x.dash.length === 0;
      const styled = p.shape === 'dot' ? fills(st, s.fill || s.colour)
        : p.shape === 'target' ? draws(st, s.width) && fills(st2, s.colour)
          : p.shape === 'cross' ? draws(st, s.width * 1.6)
            : !!st && colourOf(st.draw) === s.colour && colourOf(st.fill) === (s.fill || s.colour) && Math.abs(st.width - s.width) <= TOL;
      if (!styled) err(`${p.shape} mark style`);
      const c = got[0].subs;
      let good = true;
      if (p.shape === 'dot') good = got[0].cmd === 'fill' && c.length === 1 && near(c[0].x, p.x) && near(c[0].y, p.y) && near(c[0].circle, h);
      else if (p.shape === 'target') {
        const d = got[1].subs;
        good = got[0].cmd === 'draw' && got[1].cmd === 'fill' && near(c[0].x, p.x) && near(c[0].y, p.y) && near(c[0].circle, h - s.width / 2) && near(d[0].x, p.x) && near(d[0].y, p.y) && near(d[0].circle, h * 0.3);
      } else if (p.shape === 'cross') {
        const q = h * 0.8;
        good = got[0].cmd === 'draw' && c.length === 2 && c.every((sub) => sub.segs.length === 1 && near(Math.abs(sub.x - p.x), q) && near(Math.abs(sub.y - p.y), q) && near(sub.segs[0].x + sub.x, 2 * p.x, 2) && near(sub.segs[0].y + sub.y, 2 * p.y, 2));
      } else if (p.shape === 'triangle') {
        const q = h * 1.1, v = c[0] ? [[c[0].x, c[0].y], ...c[0].segs.map((g) => [g.x, g.y])] : [];
        const want = [[p.x, p.y + q], [p.x + q * 0.866, p.y - q / 2], [p.x - q * 0.866, p.y - q / 2]];
        good = got[0].cmd === 'filldraw' && c.length === 1 && c[0].closed && v.length === 3 && v.every(([x, y], i) => near(x, want[i][0]) && near(y, want[i][1]));
      }
      if (!good) err(`${p.shape} mark at (${p.x}, ${p.y}) read back wrong`);
      stats.marks++;
      continue;
    }
    // paths
    if (p.type === 'circle' && p.r > ARC_MAX_MM) { large(p, s, false); stats.circles++; continue; }
    if (p.type === 'arc' && p.r > ARC_MAX_MM) { large(p, s, true); stats.arcs++; continue; }
    if (p.type === 'poly') {
      let i = 0;
      const pts = p.pts;
      while (i < p.n && !(Number.isFinite(pts[2 * i]) && Number.isFinite(pts[2 * i + 1]))) i++;
      let first = true, chunks = 0;
      while (i < p.n - 1 && k < items.length) {
        const g = items[k];
        if (g.kind !== 'sub' || g.clip !== p.clip || !sameStroke(t.styles.get(g.style), s)) { err(`poly at point ${i}: style or clip`); break; }
        const sub = g.sub, v = [[sub.x, sub.y], ...sub.segs.map((q) => [q.x, q.y])];
        if (sub.segs.some((q) => q.t !== 'line')) err('poly with curves');
        if (v.length > POLY_CHUNK) err(`a chunk of ${v.length} points`);
        for (let j = 0; j < v.length; j++) {
          const q = i + j;
          if (!(q < p.n) || !near(v[j][0], pts[2 * q]) || !near(v[j][1], pts[2 * q + 1])) { err(`poly point ${q} off`); break; }
        }
        if (!first && v.length < 2) err('empty chunk');
        i += v.length - 1; first = false; chunks++; k++;
        stats.points += v.length - 1;
      }
      if (i !== p.n - 1) err(`poly: ${i + 1} of ${p.n} points read`);
      stats.polys++;
      continue;
    }
    if (!it || it.kind !== 'sub') { err(`prim ${pi} (${p.type}, ${ROLE_NAMES[p.role]}) missing`); continue; }
    k++;
    if (it.clip !== p.clip) err(`prim ${pi}: clip ${it.clip}`);
    if (!sameStroke(t.styles.get(it.style), s)) err(`prim ${pi} (${ROLE_NAMES[p.role]}): stroke ${JSON.stringify(t.styles.get(it.style))} for ${JSON.stringify(s)}`);
    const sub = it.sub;
    if (p.type === 'circle') {
      if (!(sub.circle !== null && near(sub.x, p.cx) && near(sub.y, p.cy) && near(sub.circle, p.r))) err(`circle ${pi} read back off`);
      stats.circles++;
    } else if (p.type === 'line') {
      if (!(sub.segs.length === 1 && sub.segs[0].t === 'line' && near(sub.x, p.x0) && near(sub.y, p.y0) && near(sub.segs[0].x, p.x1) && near(sub.segs[0].y, p.y1))) err(`line ${pi} read back off`);
      stats.lines++;
    } else if (p.type === 'arc') {
      const g = sub.segs[0];
      if (sub.segs.length !== 1 || !near(sub.x, p.x0) || !near(sub.y, p.y0)) { err(`arc ${pi}: start or pieces`); continue; }
      if (g.t === 'line') {
        const half = Math.min(Math.abs(p.sweep), Math.PI) / 2;
        if (!(p.r * (1 - Math.cos(half)) < 1e-5 && near(g.x, p.x1) && near(g.y, p.y1))) err(`arc ${pi} written flat`);
      } else if (g.t === 'arc') {
        if (!(near(g.r, p.r) && near(g.cx, p.cx) && near(g.cy, p.cy) && near(g.x, p.x1) && near(g.y, p.y1) && near(g.d * p.r, p.sweep * p.r) && near(g.a * p.r, p.start * p.r))) err(`arc ${pi} (${ROLE_NAMES[p.role]}, r ${p.r}) read back off: r ${g.r - p.r} c ${g.cx - p.cx},${g.cy - p.cy} end ${g.x - p.x1},${g.y - p.y1} d ${(g.d - p.sweep) * p.r} a ${(g.a - p.start) * p.r}`);
      } else err(`arc ${pi} as ${g.t}`);
      stats.arcs++;
    }
  }
  if (k !== items.length) err(`${items.length - k} items left over after the prims`);
  ok(errs.length === 0, `${what}: ${errs.join('; ')}`);
  stats.worst = Math.max(stats.worst, worst);
  return t;
}
