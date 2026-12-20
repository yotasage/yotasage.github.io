/**
 * P5a (D53), P6c-1 (D56, B-JS): how a trace's look beyond its colour is drawn (width, dash, markers, opacity), out of
 * the page's first load: frame.ts' `TraceSink.put` hands an item of a trace whose style `hasLook` to the drawing set
 * here when this module is imported (`setLookPut`), and draws it in its colour alone until then. The page loads it as
 * the part `lookDraw` (components/Inl/lookDrawPart.ts) when a chart's style first has a look, and on idle; the exports
 * and the report (components/Inl/exportRun.ts) and the tests that draw looks import it themselves.
 */
import { dashOf, type DisplayItem, type DLMarkers, type DLPath } from '../../plotter/scene/list';
import { hasLook, LOOK_MARKER_SIZE, recolour, setLookPut, setOrderDone, type ChartTrace, type LineMarks, type TraceKind, type TraceStyle } from './frame';

const stroked = (kind: TraceKind): boolean => kind === 'line' || kind === 'guide';
const marked = (kind: TraceKind): boolean => kind === 'line' || kind === 'points';

function relook(it: DisplayItem, s: TraceStyle, kind: TraceKind, op: number | null): DisplayItem {
  switch (it.k) {
    case 'clip':
      return { ...it, items: it.items.map((c) => relook(c, s, kind, op)) };
    case 'path': {
      let out: DLPath = it;
      if (it.stroke && stroked(kind) && (s.width !== undefined || s.dash !== undefined)) {
        const stroke = { ...it.stroke };
        if (s.width !== undefined) stroke.width = s.width;
        if (s.dash === 'solid') {
          if (stroke.dash?.length) delete stroke.dash;
        } else if (s.dash !== undefined) stroke.dash = dashOf(s.dash);
        out = { ...it, stroke };
      }
      return op === null ? out : { ...out, alpha: (out.alpha ?? 1) * op };
    }
    case 'markers': {
      let out: DLMarkers = it;
      if (marked(kind)) {
        if (s.marker !== undefined && s.marker !== 'none' && s.marker !== it.shape) out = { ...out, shape: s.marker };
        if (s.markerSize !== undefined && s.markerSize !== it.size) out = { ...out, size: s.markerSize };
      }
      return op === null ? out : { ...out, alpha: (out.alpha ?? 1) * op };
    }
    default:
      return op === null ? it : { ...it, alpha: (it.alpha ?? 1) * op };
  }
}

/**
 * A copy of one item of a trace of `kind` in the style's look: the colour as `recolour`; on a `line` or `guide`
 * trace's stroked paths the width and the dash (`solid` takes a dash away); on a `line` or `points` trace's markers
 * the size and the shape (`none` leaves a symbol as it is: `putLook` drops a line trace's own markers); the opacity
 * multiplies the alpha of every item, also inside clips. Hidden and label are not the items' business.
 */
export function restyle(item: DisplayItem, s: TraceStyle, kind: TraceKind): DisplayItem {
  const it = s.colour ? recolour(item, s.colour) : item;
  if (!hasLook(s)) return it;
  return relook(it, s, kind, s.opacity !== undefined && s.opacity !== 1 ? s.opacity : null);
}

/** The markers a marker look adds at the points of a restyled stroked path (null for anything else). */
export function lineMarkers(path: DisplayItem, s: TraceStyle): DLMarkers | null {
  if (path.k !== 'path' || !path.stroke || !s.marker || s.marker === 'none' || path.xy.length < 2) return null;
  const out: DLMarkers = { k: 'markers', shape: s.marker, xy: path.xy, size: s.markerSize ?? LOOK_MARKER_SIZE, color: path.stroke.color };
  if (path.alpha !== undefined) out.alpha = path.alpha;
  return out;
}

/**
 * `TraceSink.put` for an item of trace `id` whose style has a look: restyled; a line trace's `marker` shape reshapes
 * its own markers when it draws any (markers added at its lines before they came are taken out again) or adds markers
 * after each of its stroked paths; `none` drops its own. `marks` is the sink's record of what each line trace added.
 */
function putLook(into: DisplayItem[], id: string, item: DisplayItem, s: TraceStyle, kind: TraceKind, marks: Map<string, LineMarks>): void {
  const out = restyle(item, s, kind);
  if (kind !== 'line' || s.marker === undefined) {
    into.push(out);
    return;
  }
  const m = marks.get(id);
  if (out.k === 'markers') {
    if (s.marker === 'none') return;
    if (Array.isArray(m)) for (const a of m) {
      const i = a.into.lastIndexOf(a.item);
      if (i >= 0) a.into.splice(i, 1);
    }
    marks.set(id, 'own');
    into.push(out);
    return;
  }
  into.push(out);
  if (m === 'own') return;
  const mk = lineMarkers(out, s);
  if (!mk) return;
  into.push(mk);
  if (m) m.push({ into, item: mk });
  else marks.set(id, [{ into, item: mk }]);
}

setLookPut(putLook);

// ── K13b (BL451): the traces' order (out of the first load with the looks' drawing) ──────────────────────────────

/**
 * K13b (BL451): the traces' order: those of `stored` that are here, in its order, and each other one put right after
 * the trace it follows in `defaults` (at the start when it has none before it).
 */
export function mergeOrder(defaults: readonly string[], stored: readonly string[] | undefined): string[] {
  if (!stored?.length) return [...defaults];
  const here = new Set(defaults);
  const out = [...new Set(stored)].filter((id) => here.has(id));
  const known = new Set(out);
  for (let i = 0; i < defaults.length; i++) {
    const id = defaults[i];
    if (known.has(id)) continue;
    let at = 0;
    for (let k = i - 1; k >= 0; k--) {
      const j = out.indexOf(defaults[k]);
      if (j >= 0) {
        at = j + 1;
        break;
      }
    }
    out.splice(at, 0, id);
    known.add(id);
  }
  return out;
}

/** K13b (BL451): a chart's traces in drawing order (first drawn first; those not drawn after the one they follow in the list). */
export const drawOrderOf = (traces: readonly ChartTrace[]): string[] =>
  mergeOrder(traces.map((q) => q.id), traces.filter((q) => q.z !== undefined).sort((a, b) => a.z! - b.z!).map((q) => q.id));

/** K13b (BL451): the indices of the longest increasing run in `ranks` (the traces an order keeps in their drawn order). */
export function keptInOrder(ranks: readonly number[]): Set<number> {
  const n = ranks.length;
  const len = new Array<number>(n).fill(1);
  const prev = new Array<number>(n).fill(-1);
  let best = -1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) if (ranks[j] < ranks[i] && len[j] + 1 > len[i]) {
      len[i] = len[j] + 1;
      prev[i] = j;
    }
    if (best < 0 || len[i] > len[best]) best = i;
  }
  const out = new Set<number>();
  for (let i = best; i >= 0; i = prev[i]) out.add(i);
  return out;
}

/**
 * The traces in a style's order (`TraceSink.done`): the traces the order keeps in their drawn order (the longest run of
 * them in it) stay as the builder put them, interleaved or not; only the others' items move, each group after the last
 * item of a trace below it in the order (else before the first trace item). Returns the traces in that order.
 */
export function orderTraces(traces: ChartTrace[], order: readonly string[], lists: ReadonlySet<DisplayItem[]>, owner: ReadonlyMap<DisplayItem, string>): ChartTrace[] {
  const drawn = drawOrderOf(traces);
  const ids = mergeOrder(drawn, order);
  const rank = new Map(ids.map((id, i) => [id, i]));
  // The traces the order keeps in their drawn order (the longest run of them in it) stay as the builder put them,
  // interleaved or not; only the others' items move, each after the last item of a trace below it in the order.
  const kept = keptInOrder(drawn.map((id) => rank.get(id) ?? 0));
  const moved = new Set(drawn.filter((_, i) => !kept.has(i)));
  for (const t of traces) if (t.z !== undefined) t.z = rank.get(t.id);
  if (moved.size) for (const list of lists) reorder(list, moved, rank, owner);
  return [...traces].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
}

function reorder(list: DisplayItem[], moved: ReadonlySet<string>, rank: ReadonlyMap<string, number>, owner: ReadonlyMap<DisplayItem, string>): void {
  const out: DisplayItem[] = [];
  const groups = new Map<string, { items: DisplayItem[]; at: number }>();
  for (const it of list) {
    const id = owner.get(it);
    if (id !== undefined && moved.has(id)) {
      let g = groups.get(id);
      if (!g) groups.set(id, (g = { items: [], at: out.length }));
      g.items.push(it);
    } else out.push(it);
  }
  if (!groups.size) return;
  const rk = (it: DisplayItem): number | undefined => {
    const id = owner.get(it);
    return id === undefined ? undefined : rank.get(id);
  };
  for (const [id, g] of [...groups].sort((a, b) => (rank.get(a[0]) ?? 0) - (rank.get(b[0]) ?? 0))) {
    const r = rank.get(id) ?? 0;
    let at = -1;
    for (let i = out.length - 1; i >= 0; i--) {
      const q = rk(out[i]);
      if (q !== undefined && q < r) {
        at = i + 1;
        break;
      }
    }
    if (at < 0) {
      const first = out.findIndex((it) => rk(it) !== undefined);
      at = first >= 0 ? first : Math.min(g.at, out.length);
    }
    out.splice(at, 0, ...g.items);
  }
  list.length = 0;
  for (const it of out) list.push(it);
}

setOrderDone(orderTraces);
