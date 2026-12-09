/**
 * P5a (D53), P6c-1 (D56, B-JS): how a trace's look beyond its colour is drawn (width, dash, markers, opacity), out of
 * the page's first load: frame.ts' `TraceSink.put` hands an item of a trace whose style `hasLook` to the drawing set
 * here when this module is imported (`setLookPut`), and draws it in its colour alone until then. The page loads it as
 * the part `lookDraw` (components/Inl/lookDrawPart.ts) when a chart's style first has a look, and on idle; the exports
 * and the report (components/Inl/exportRun.ts) and the tests that draw looks import it themselves.
 */
import { dashOf, type DisplayItem, type DLMarkers, type DLPath } from '../../plotter/scene/list';
import { hasLook, LOOK_MARKER_SIZE, recolour, setLookPut, type LineMarks, type TraceKind, type TraceStyle } from './frame';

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
