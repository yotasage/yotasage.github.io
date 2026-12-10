// U8d-2a (D43): the notes part, loaded on a Text or Arrow press, when the document has notes, or when the page is idle
// (components/Fft/lazy.tsx `notesPart`; "Loading the notes" while it arrives). It holds what the first load does not:
// - the notes' grip (`PressGrip`, lent to PlotStage's press order after the callouts: ../usePlotPointer.ts): with
//   Pointer, Text or Arrow a press on a note's body, tip or tail drags it (one undo entry "Move note"/"Move arrow" on the
//   release, none under 1 px, on Escape or a pointercancel); with Text a press on the plot area places "Note" and opens
//   the editor, with Arrow a drag draws from the tip (the press) to the tail (the release; a click gives a short arrow)
//   and opens the editor for its label. Placing and typing are one entry ("Add note"/"Add arrow": the gesture is
//   begun here and ended by the editor); a new text left empty leaves none;
// - the inline editor: components/Plotter/ItemTextEditor.tsx imported unchanged, mounted only once the note is in the
//   scene's figure (it reads the note's box once, at mount); Enter commits, Shift+Enter is a new line, Escape keeps a new
//   note as placed, a press elsewhere commits first (this layer's capture listener);
// - the selected note (a press on it; its dashed box `fft-note-sel`): Delete removes it (PlotStage's router action), Enter or F2 on the plot edits
//   it, and a double click (or double tap) on a note edits it (the grip's `reset`, before the view's Fit), as a long
//   press does on a touch screen (the grip's `hold`, U8d-2b); Escape with Text or Arrow goes back to Pointer.
// - U8d-2b: the Markers tab's Notes list (./NotesList.tsx) is a chunk of its own, loaded with the Markers table.
// Everything the page has comes in as props (the scene module, the store, `t`): this chunk imports no first-load module
// (notes-U8b.md). For the harness the plot's wrap carries `data-notes` ("id|kind|tipX|tipY|tailX|tailY|boxX|boxY|boxW|
// boxH;…", 0.1 px, CSS px of the canvas) and `data-note-sel`.
import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import ItemTextEditor from '../../Plotter/ItemTextEditor';
import type { DragSink } from '../../Plotter/usePlotterSession';
import type { FigureConfig, SiteShade } from '../../../lib/plotter/types';
import type { PlotLayout } from '../../../lib/plotter/layout';
import type { PageTrace } from '../../../lib/plotter/traceResolve';
import type { FftNote } from '../../../lib/fft/state/doc';
import type { FftView } from '../../../lib/fft/plot/figureParts';
import type { FftAction, FftStore } from '../../../lib/fft/state/store';
import type { NoteHandle, NotePlace, ViewScene } from '../../../lib/fft/plot/scene';
import type { TFunc } from '../../../lib/ui/i18n';
import type { Scene } from '../useScene';
import type { PlotTool, PressGrip } from '../usePlotPointer';

export interface NotesLayerProps {
  /** Set to this part's grip while it is mounted. */
  grip: MutableRefObject<PressGrip | null>;
  /** X2b-1a: set to the Delete key's part here (the selected note removed: true) while it is mounted. */
  del: MutableRefObject<(() => boolean) | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  scene: ViewScene | null;
  mod: Scene;
  /** The plot's view (its tab, unit, scale and window view: where a new note belongs). */
  view: FftView;
  tool: PlotTool;
  setTool: (t: PlotTool) => void;
  shade: SiteShade;
  width: number;
  height: number;
  store: FftStore;
  t: TFunc;
}

/** What a press takes: a note's handle (`id`), or a new note's place (no `id`). */
interface Hit {
  id?: string;
  kind: FftNote['kind'];
  handle: NoteHandle;
  place?: NotePlace;
}

interface Drag {
  id: string;
  kind: FftNote['kind'];
  handle: NoteHandle;
  isNew: boolean;
  base: FftNote;
  place: NotePlace;
  scene: ViewScene;
  p0: { x: number; y: number };
  p: { x: number; y: number } | null;
  raf: number;
}

/** A click with Arrow (under this many px) draws this arrow: its tail up and to the right of the tip. */
const CLICK_PX = 5;
const SHORT_ARROW: readonly [number, number] = [40, -40];

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|submit|reset|color|file)$/.test((el as HTMLInputElement).type)));

const r1 = (v: number) => Math.round(v * 10) / 10;

/** The notes' places as the harness reads them (`data-notes`). */
const placesText = (places: readonly NotePlace[]) =>
  places
    .map((p) => [p.id, p.kind, r1(p.tip.x), r1(p.tip.y), p.tail ? r1(p.tail.x) : '', p.tail ? r1(p.tail.y) : '', ...(p.box ? [r1(p.box.x), r1(p.box.y), r1(p.box.w), r1(p.box.h)] : ['', '', '', ''])].join('|'))
    .join(';');

/** The selection's box: a textbox's box, an arrow's tip, tail and label together (CSS px, 3 px out). */
function selBox(p: NotePlace) {
  const xs = [p.tip.x, ...(p.tail ? [p.tail.x] : []), ...(p.box ? [p.box.x, p.box.x + p.box.w] : [])];
  const ys = [p.tip.y, ...(p.tail ? [p.tail.y] : []), ...(p.box ? [p.box.y, p.box.y + p.box.h] : [])];
  const x = Math.min(...xs) - 3;
  const y = Math.min(...ys) - 3;
  return { left: x, top: y, width: Math.max(...xs) + 3 - x, height: Math.max(...ys) + 3 - y };
}

export default function NotesLayer(props: NotesLayerProps) {
  const live = useRef(props);
  live.current = props;
  const [edit, setEdit] = useState<{ id: string; kind: FftNote['kind']; isNew: boolean } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const selRef = useRef(sel);
  selRef.current = sel;
  const editRef = useRef(edit);
  editRef.current = edit;
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const commitRef = useRef<(() => void) | null>(null);
  const cache = useRef<{ scene: ViewScene | null; places: NotePlace[] }>({ scene: null, places: [] });

  /** The shown notes' places on the scene (cached per scene). */
  const places = (): NotePlace[] => {
    const { scene, shade, mod } = live.current;
    if (!scene) return [];
    if (cache.current.scene !== scene) cache.current = { scene, places: mod.notePlaces(scene, shade) };
    return cache.current.places;
  };

  // X2b-1a: Delete (and Backspace) removes the selected note first, before a selected marker and the active cursor
  // (the page's router, ../useFftKeys.ts, through PlotStage's `del`); not while its text is edited or with the plot inert.
  props.del.current = () => {
    const { store, mod, canvas } = live.current;
    const n = editRef.current || canvas.current?.closest('[inert]') ? null : store.getState().history.present.notes?.find((x) => x.id === selRef.current);
    if (!n) return false;
    setSel(null);
    store.dispatch(mod.noteDelete(n.id, n.kind));
    return true;
  };

  useLayoutEffect(() => {
    const P = () => live.current;
    const dispatch = (a: FftAction) => P().store.dispatch(a);
    const notes = () => P().store.getState().history.present.notes ?? [];
    const canvas = P().canvas.current;
    const wrap = canvas?.parentElement ?? null;
    let d: Drag | null = null;

    const show = (g: Drag) => {
      g.raf = 0;
      if (g.p) dispatch(P().mod.noteMove(g.id, g.kind, { at: P().mod.dragNote(g.scene, g.base, g.place, g.handle, g.p0, g.p) }));
    };
    const finish = (cancelled: boolean) => {
      const g = d;
      if (!g) return;
      d = null;
      if (canvas) delete canvas.dataset.note;
      if (g.raf) {
        window.cancelAnimationFrame(g.raf);
        if (!cancelled) show(g);
      }
      if (cancelled) return dispatch({ type: 'cancel' });
      if (!g.isNew) return dispatch({ type: g.p ? 'commit' : 'cancel' });
      // A new arrow from a click: a short one up and to the right.
      if (g.kind === 'arrow' && !g.p) {
        g.p = { x: g.p0.x + SHORT_ARROW[0], y: g.p0.y + SHORT_ARROW[1] };
        show(g);
      }
      // The gesture stays open: the editor ends it (one entry for placing and typing).
      setEdit({ id: g.id, kind: g.kind, isNew: true });
    };

    const grip: PressGrip<Hit> = {
      hit: (x, y) => {
        const { scene, tool, mod } = P();
        if (!scene || tool === 'zoom' || tool === 'pan' || editRef.current) return null;
        const h = mod.noteAt(places(), x, y);
        if (h) return { id: h.place.id, kind: h.place.kind, handle: h.handle, place: h.place };
        setSel(null);
        const s = scene.sub;
        if (tool === 'pointer' || x < s.x || x > s.x + s.width || y < s.y || y > s.y + s.height) return null;
        return tool === 'arrow' ? { kind: 'arrow', handle: 'tail' } : { kind: 'textbox', handle: 'body' };
      },
      start: (hit, p) => {
        const { scene, mod, view, t } = P();
        if (!scene) return;
        if (canvas) canvas.dataset.labelPress = '1';
        const isNew = !hit.id;
        dispatch({ type: 'begin', label: { key: `fft.undo.${hit.kind === 'arrow' ? 'arrow' : 'note'}${isNew ? 'Add' : 'Move'}` } });
        let base: FftNote | undefined;
        let place = hit.place;
        if (isNew) {
          const before = notes().length;
          // The press's place on the note's axes (a textbox's anchor, an arrow's tip and, until the drag, its tail).
          const at = mod.dragNote(scene, { kind: 'textbox' } as FftNote, { tip: p } as NotePlace, 'body', p, p);
          const where = mod.noteWhere({ tab: view.tab, yUnit: view.yUnit, scale: view.scale, windowView: view.windowView });
          const arrow = hit.kind === 'arrow';
          dispatch(mod.noteAdd({ kind: hit.kind, tab: view.tab, x: at.x, y: at.y, ...(arrow ? { x2: at.x, y2: at.y } : {}), text: arrow ? '' : t('fft.notes.new'), ...where }));
          const list = notes();
          // None added (NOTES_MAX, or a place the note cannot keep): nothing to undo.
          if (list.length === before) return dispatch({ type: 'cancel' });
          base = list[list.length - 1];
          place = { id: base.id, kind: hit.kind, tip: p, ...(arrow ? { tail: p } : {}) };
        } else base = notes().find((n) => n.id === hit.id);
        if (!base || !place) return dispatch({ type: 'cancel' });
        setSel(base.id);
        d = { id: base.id, kind: base.kind, handle: hit.handle, isNew, base, place, scene, p0: p, p: null, raf: 0 };
      },
      move: (x, y) => {
        const g = d;
        // A new text box is placed by the press alone.
        if (!g || (g.isNew && g.kind === 'textbox')) return;
        if (!g.p && Math.hypot(x - g.p0.x, y - g.p0.y) < (g.isNew ? CLICK_PX : 1)) return;
        g.p = { x, y };
        if (canvas) canvas.dataset.note = '1';
        if (!g.raf) g.raf = window.requestAnimationFrame(() => show(g));
      },
      end: finish,
      // U8d-2b: a finger held still on a note (./plotTouch's long press) opens its editor; the drag ends without an entry.
      hold: () => {
        const g = d;
        if (!g || g.isNew || g.p) return false;
        finish(true);
        setSel(g.id);
        setEdit({ id: g.id, kind: g.kind, isNew: false });
        return true;
      },
      reset: (x, y) => {
        const h = P().scene && P().mod.noteAt(places(), x, y);
        if (!h || editRef.current) return false;
        setSel(h.place.id);
        setEdit({ id: h.place.id, kind: h.place.kind, isNew: false });
        return true;
      },
    };
    P().grip.current = grip;

    const onKey = (e: KeyboardEvent) => {
      // Escape ends a drag (no entry) before anything else hears it.
      if (d && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        return finish(true);
      }
      // Not while typing, editing, or with the analyzer inert (the Theory tab shows: the page's keysOff).
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || editRef.current || canvas?.closest('[inert]')) return;
      const { tool, setTool } = P();
      const n = notes().find((x) => x.id === selRef.current);
      if ((e.key === 'Enter' || e.key === 'F2') && n && e.target === canvas && places().some((p) => p.id === n.id)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setEdit({ id: n.id, kind: n.kind, isNew: false });
      } else if (e.key === 'Escape' && (tool === 'text' || tool === 'arrow')) setTool('pointer');
      else if (e.key === 'Escape' && n) setSel(null);
    };
    // A press anywhere on the plot but the field commits the open edit first (the plotter's rule).
    const onDown = (e: PointerEvent) => {
      if (commitRef.current && e.target !== fieldRef.current) commitRef.current();
    };
    // The pointer over a note (Pointer, Text, Arrow) shows that it moves.
    const onHover = (e: PointerEvent) => {
      if (!canvas || d || e.buttons) return;
      const { tool, mod } = P();
      const r = canvas.getBoundingClientRect();
      const over = tool !== 'zoom' && tool !== 'pan' && !!mod.noteAt(places(), e.clientX - r.left, e.clientY - r.top);
      if (over) canvas.dataset.note = '1';
      else delete canvas.dataset.note;
    };
    document.addEventListener('keydown', onKey, true);
    wrap?.addEventListener('pointerdown', onDown, true);
    canvas?.addEventListener('pointermove', onHover);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      wrap?.removeEventListener('pointerdown', onDown, true);
      canvas?.removeEventListener('pointermove', onHover);
      if (d) finish(true);
      if (P().grip.current === grip) P().grip.current = null;
      P().del.current = null;
    };
  }, []);

  const { scene, mod, shade, width, height, store, t, canvas } = props;
  const shown = scene ? places() : [];
  const selPlace = sel ? shown.find((p) => p.id === sel) : undefined;
  useEffect(() => {
    const w = canvas.current?.parentElement;
    if (!w) return;
    w.dataset.notes = placesText(shown);
    w.dataset.noteSel = selPlace?.id ?? '';
  });

  const theme = scene ? mod.resolvePlotTheme(scene.figure.theme, shade) : null;
  // The editor mounts once the note is in the scene's figure (a new note arrives with the next render).
  const inFigure = !!(edit && scene?.figure.annotations.some((a) => a.id === edit.id));
  let editor = null;
  if (edit && scene && theme && inFigure) {
    const { id, kind } = edit;
    const textOf = (patch: Partial<FigureConfig>) => patch.annotations?.find((a) => a.id === id)?.text;
    const sink = {
      begin: (label) => store.dispatch({ type: 'begin', label }),
      update: (patch) => {
        const text = textOf(patch);
        if (text !== undefined) store.dispatch(mod.noteEdit(id, text, kind));
      },
      commit: () => store.dispatch({ type: 'commit' }),
      cancel: () => store.dispatch({ type: 'cancel' }),
      view: () => {},
      viewCommit: () => {},
      nudge: () => {},
    } satisfies DragSink;
    editor = (
      <ItemTextEditor
        key={id}
        edit={{ kind: 'annotation', id, isNew: edit.isNew }}
        figure={scene.figure}
        layout={scene.layout as unknown as PlotLayout<PageTrace>}
        theme={theme}
        width={width}
        height={height}
        t={(k) => t(k === 'plotter.a11y.editArrow' ? 'fft.notes.editArrow' : 'fft.notes.editText')}
        fieldRef={fieldRef}
        commitRef={commitRef}
        drag={sink}
        onUpdateFigure={(patch) => sink.update(patch)}
        onSelectItem={(item) => setSel(item ? item.id : null)}
        onDone={(byKey) => {
          // At once: the press that committed it goes on to the notes (the plotter's rule).
          editRef.current = null;
          setEdit(null);
          if (byKey) canvas.current?.focus({ preventScroll: true });
        }}
      />
    );
  }
  return (
    <>
      {selPlace && theme && !edit && (
        <div
          data-testid="fft-note-sel"
          data-id={selPlace.id}
          aria-hidden="true"
          style={{ position: 'absolute', zIndex: 4, pointerEvents: 'none', ...selBox(selPlace), border: `1.5px dashed ${theme.select}`, borderRadius: 3 }}
        />
      )}
      {editor}
    </>
  );
}
