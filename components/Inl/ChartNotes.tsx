/**
 * V5b (D36, D37, notes-V0 §6 "Annotations"), the part `notes` since P2 (D56, BL440; loaded on first use by
 * notesPart.ts): the notes of a chart on the page, laid out by lib/inl/plot/annotate.ts on the panels the chart just drew
 * and drawn between its list and its legend (`draw`). useChartNotes.tsx, in the first load,
 * renders `ChartNotesHost` once the part is there; the host runs `useNotesImpl` and hands its `draw` and
 * `skip` to the chart through the first-load hook, which redraws the chart when they change. On the chart box, in the
 * capture phase after the legend's listener and before the chart's own pick, hover and range drag:
 * - the Text tool (T) places a box where clicked and opens the inline editor; the Arrow tool (A) draws from where the
 *   press began (tail) to where it ends (tip), then the editor for its optional label; the Marker tool (M) pins a marker
 *   to the nearest code of the shown trace nearest the pointer (`markerAt`), only on charts with points to pin to (`markers`:
 *   codes, or K27c's visits, times, bits and averaging times, noteSpec.ts);
 * - with Select, Pan or Zoom box, a press on a note selects it (its handles drawn) and a drag moves it by the handle hit
 *   (`dragNote`, shown live, one undo entry when let go); a double-click edits its text; the view hook skips a press on
 *   a note (`skip`), so panning and zooming off a note work as before.
 * K14 (BL434), by keyboard on the focused box (lib/inl/plot/noteKeys.ts, the plotter's rules): Tab and Shift+Tab step
 * through the notes, the arrow keys move the selected one (one undo entry per burst; a marker steps along its codes
 * and moves its label), Enter or F2 edit it; a live region says what is selected and which keys act on it.
 * The selected note's popover (NoteParts.tsx) sets its colour and text size, edits and deletes it; markers whose code or
 * trace is gone are named on a line under the chart with a way to delete them. For the harness the box carries
 * `data-notes` (each note's anchor, tail, box and panel, the orphans and the selection, as JSON).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/inlNotes';
import type { DisplayItem } from '../../lib/plotter/scene/list';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import type { ChartPanel } from '../../lib/inl/plot/frame';
import {
  dragNote, markerAt, newNote, nextNoteId, noteHit, noteLayout, noteNumber, onNote, NOTE_KIND_KEYS,
  type InlNote, type MarkerSource, type NoteBox, type NoteHandle, type NoteLayout, type NoteOptions,
} from '../../lib/inl/plot/annotate';
import { PLOTS_LIMITS, type PlotWords } from '../../lib/inl/plot/plotState';
import { getTool, noteTool, setTool, spaceHeld } from './plotViews';
import { NOTE_ARROWS, nextNote, noteStep, stepCode } from '../../lib/inl/plot/noteKeys';
import { noteAsked, selectNote, selectedNote, setOrphans, subscribeNotes, takeNoteAsk, useNotes, useSelectedNote } from './plotNotes';
import { noteMeasure } from './noteMeasure';
import { addNoteTo, putNoteIn } from './noteOps';
import { resultsSource } from './noteSources';
import { NoteEditor, NoteOrphans, NotePopover, type Editing } from './NoteParts';
import sh from '../../styles/InlShell.module.css';
import { onControl, type ChartNotesOptions, type NoteDraw, type NotesImpl } from './useChartNotes';

export { deleteNote } from './noteOps';

/** A chart's notes as this part gives them: the first-load hook's three functions and what is rendered beside the box. */
interface ChartNotesImpl extends NotesImpl {
  overlay: ReactNode;
}

/** A frame's `NoteDraw` with its marker source made (a results chart hands over its data, `results`). */
type Drawn = NoteDraw & { source: MarkerSource | null };

const resolve = (d: NoteDraw): Drawn => {
  if (d.source !== undefined) return d as Drawn;
  const r = d.results;
  return { ...d, source: r ? resultsSource(r.kind, r.series, r.colour, r.style, r.compare) : null };
};

/** The layout's words: the marker's label and the empty text box's placeholder. */
function noteOptions(d: Drawn, t: PlotWords): NoteOptions {
  return {
    measure: noteMeasure(), source: d.source, unit: d.unit, placeholder: t('inl.ann.placeholder'),
    label: d.label ?? ((code, value) => t('inl.ann.markerLabel', { code, value: `${noteNumber(value)}${d.unit ? ` ${d.unit}` : ''}` })),
  };
}


interface Laid {
  NL: NoteLayout;
  d: Drawn;
}

const inRect = (r: { x: number; y: number; w: number; h: number }, px: number, py: number) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
const COLOUR_MS = 350;

/** The handles of the selected note (screen only): a dashed frame round its box and a square on each end. */
function selection(NL: NoteLayout, id: string | null, th: ChartTheme): DisplayItem[] {
  const b = id ? NL.boxes.find((q) => q.id === id) : null;
  if (!b) return [];
  const out: DisplayItem[] = [];
  const stroke = { color: th.accent, width: 1.25 };
  if (b.rect) out.push({ k: 'rrect', x: b.rect.x - 3, y: b.rect.y - 3, w: b.rect.w + 6, h: b.rect.h + 6, r: 5, stroke: { ...stroke, dash: [4, 3] } });
  const sq = (x: number, y: number) => out.push({ k: 'rrect', x: x - 4, y: y - 4, w: 8, h: 8, r: 1.5, fill: th.plot, stroke });
  if (b.kind === 'arrow') {
    sq(b.ax, b.ay);
    sq(b.bx, b.by);
  } else if (b.kind === 'marker') sq(b.ax, b.ay);
  return out;
}

/**
 * Rendered by useChartNotes.tsx once the part is there, always beside the chart box (its overlay hidden with `quiet`):
 * runs the notes' hook and hands its functions to the chart through `sink`, calling `changed` when `draw` changes (the
 * chart redraws with it) and when it leaves.
 */
export function ChartNotesHost({ opts, sink, changed }: { opts: ChartNotesOptions; sink: MutableRefObject<NotesImpl | null>; changed: () => void }) {
  const nt = useNotesImpl(opts);
  useLayoutEffect(() => {
    sink.current = nt;
  });
  useLayoutEffect(() => changed(), [nt.draw, changed]);
  useLayoutEffect(() => () => {
    sink.current = null;
    changed();
  }, [sink, changed]);
  return opts.quiet ? null : <>{nt.overlay}</>;
}

function useNotesImpl(opts: ChartNotesOptions): ChartNotesImpl {
  const { t } = useI18n();
  const { key } = opts;
  const stored = useNotes(key);
  const selected = useSelectedNote(key);
  const [live, setLive] = useState<InlNote | null>(null);
  const [pending, setPending] = useState<InlNote | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [pressing, setPressing] = useState(false);
  const [tick, setTick] = useState(0);
  const [said, setSaid] = useState('');
  const laid = useRef<Laid | null>(null);
  const selSig = useRef('');
  const o = useRef(opts);
  o.current = opts;
  // A dragged or recoloured note shows at once; the committed one arrives through the store and the live one is let go.
  useEffect(() => setLive(null), [stored]);

  const shown = useMemo(() => {
    let l: readonly InlNote[] = live ? stored.map((n) => (n.id === live.id ? live : n)) : stored;
    if (pending) l = [...l, pending];
    return l;
  }, [stored, live, pending]);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const storedRef = useRef(stored);
  storedRef.current = stored;

  const options = useCallback((d: Drawn): NoteOptions => noteOptions(d, t as PlotWords), [t]);

  const draw = useCallback((frame: NoteDraw): DisplayItem[] => {
    const d = resolve(frame);
    const NL = noteLayout(shown, d.panels, d.th, options(d));
    laid.current = { NL, d };
    setOrphans(key, NL.orphans);
    const el = o.current.wrap.current;
    if (el) {
      el.dataset.notes = JSON.stringify({
        boxes: NL.boxes.map((b) => ({ id: b.id, kind: b.kind, panel: b.panel.id, ax: b.ax, ay: b.ay, bx: b.bx, by: b.by, rect: b.rect })),
        notes: shown.map((n) => ({ id: n.id, kind: n.kind, text: n.text ?? '', color: n.color, fontSize: n.fontSize ?? null, ...(n.kind === 'marker' ? { trace: n.trace, code: n.code } : {}) })),
        orphans: NL.orphans, selected,
      });
    }
    // The popover follows the selected note when a frame moves it.
    const sb = selected ? NL.boxes.find((q) => q.id === selected) : null;
    const sig = sb ? `${sb.ax},${sb.ay},${sb.bx},${sb.by},${sb.rect?.x},${sb.rect?.y},${sb.rect?.h}` : '';
    if (sig !== selSig.current) {
      selSig.current = sig;
      setTick((n) => n + 1);
    }
    // K13c: a note asked for by the chart menu before this frame was laid out is placed once it is.
    if (noteAsked(key)) queueMicrotask(() => tryAsk.current());
    return [...NL.items, ...selection(NL, selected, d.th)];
  }, [shown, options, key, selected]);

  const skip = useCallback((px: number, py: number) => onNote(laid.current?.NL, px, py), []);

  // Where the popover goes: under the selected note's box (or its anchor), in the box's coordinates.
  const anchor = (() => {
    void tick;
    const l = laid.current;
    const b = selected && l ? l.NL.boxes.find((q) => q.id === selected) : null;
    const el = opts.wrap.current;
    if (!b || !el) return null;
    const r = el.getBoundingClientRect();
    const y = b.rect ? Math.max(b.rect.y + b.rect.h, b.ay) : Math.max(b.ay, b.by);
    return { x: r.left + (b.rect ? b.rect.x : Math.min(b.ax, b.bx)), y: r.top + y + 8 };
  })();
  // The popover follows a scroll or a new frame of the chart.
  useEffect(() => {
    if (!selected) return undefined;
    const on = () => setTick((n) => n + 1);
    window.addEventListener('scroll', on, { capture: true, passive: true });
    window.addEventListener('resize', on);
    return () => {
      window.removeEventListener('scroll', on, { capture: true });
      window.removeEventListener('resize', on);
    };
  }, [selected]);
  useEffect(() => {
    if (selected) setTick((n) => n + 1);
  }, [selected, stored]);

  // The pointer, attached to the box as it is after each render (a chart's box can come and go with its tab).
  const attached = useRef<{ el: HTMLElement; off: () => void } | null>(null);
  useEffect(() => {
    const el = o.current.wrap.current;
    if (el === (attached.current?.el ?? null)) return;
    attached.current?.off();
    attached.current = el ? { el, off: attach(el) } : null;
  });
  useEffect(() => () => {
    attached.current?.off();
    attached.current = null;
  }, []);

  const keyRef = useRef(key);
  keyRef.current = key;
  const tRef = useRef(t);
  tRef.current = t;
  const redraw = () => o.current.redraw?.();

  /** Opens the editor at a point of the box for a note (new: not yet in the state). */
  const openEditor = (el: HTMLElement, note: InlNote, isNew: boolean, px: number, py: number) => {
    const r = el.getBoundingClientRect();
    setEditing({ note, isNew, x: r.left + px, y: r.top + py });
  };

  // K13c (BL454): the chart menu's "Add a note here": a text box at the point with its editor open, as the Text tool's click.
  const tryAsk = useRef<() => void>(() => {});
  tryAsk.current = () => {
    const l = laid.current;
    const el = o.current.wrap.current;
    if (!l || !el || !noteAsked(keyRef.current)) return;
    const a = takeNoteAsk(keyRef.current);
    if (!a || storedRef.current.length >= PLOTS_LIMITS.notes) return;
    const panel = l.d.panels.find((q) => q.w > 0 && q.h > 0 && inRect(q, a.px, a.py));
    const n = panel ? newNote('textbox', panel, a.px, a.py, nextNoteId(storedRef.current)) : null;
    if (!n) return;
    setPending(n);
    redraw();
    openEditor(el, n, true, a.px, a.py - 14);
  };
  useEffect(() => subscribeNotes(() => tryAsk.current()), []);

  function attach(el: HTMLElement): () => void {
    type Press =
      | { kind: 'drag'; id: number; x0: number; y0: number; note: InlNote; box: NoteBox; handle: NoteHandle; moved: boolean }
      | { kind: 'new'; id: number; x0: number; y0: number; panel: ChartPanel; tool: 'text' | 'arrow' | 'marker'; moved: boolean };
    let press: Press | null = null;
    let swallow = false;
    let cursor: string | null = null;
    const pos = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const setCursor = (on: boolean) => {
      const c = el.querySelector('canvas');
      if (!c) return;
      if (on && cursor === null) {
        cursor = c.style.cursor;
        c.style.cursor = 'move';
      } else if (!on && cursor !== null) {
        c.style.cursor = cursor;
        cursor = null;
      }
    };
    const take = (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer already gone */
      }
    };
    const full = () => storedRef.current.length >= PLOTS_LIMITS.notes;
    const onDown = (e: PointerEvent) => {
      const l = laid.current;
      if (!l || e.button !== 0 || onControl(e.target) || spaceHeld()) return;
      const p = pos(e);
      if (o.current.legendSkip?.(p.x, p.y)) return;
      const tool = getTool();
      if (noteTool(tool)) {
        const panel = l.d.panels.find((q) => q.w > 0 && q.h > 0 && inRect(q, p.x, p.y));
        if (!panel || (tool === 'marker' && !o.current.markers) || full()) return;
        take(e);
        press = { kind: 'new', id: e.pointerId, x0: p.x, y0: p.y, panel, tool: tool as 'text' | 'arrow' | 'marker', moved: false };
        return;
      }
      const hit = noteHit(l.NL, p.x, p.y);
      if (!hit) {
        if (tool === 'select') selectNote(keyRef.current, null);
        return;
      }
      const box = l.NL.boxes.find((b) => b.id === hit.id);
      const note = shownRef.current.find((n) => n.id === hit.id);
      if (!box || !note) return;
      take(e);
      selectNote(keyRef.current, hit.id);
      press = { kind: 'drag', id: e.pointerId, x0: p.x, y0: p.y, note, box, handle: hit.handle, moved: false };
      setPressing(true);
    };
    const onMove = (e: PointerEvent) => {
      const p = pos(e);
      if (!press) {
        setCursor(!noteTool(getTool()) && onNote(laid.current?.NL, p.x, p.y));
        return;
      }
      if (e.pointerId !== press.id) return;
      e.stopPropagation();
      const dx = p.x - press.x0;
      const dy = p.y - press.y0;
      if (!press.moved && Math.hypot(dx, dy) < 3) return;
      press.moved = true;
      if (press.kind === 'drag') {
        setLive(dragNote(press.note, press.handle, press.box, dx, dy, laid.current?.d.source));
        redraw();
      } else if (press.tool === 'arrow') {
        setPending(newNote('arrow', press.panel, p.x, p.y, nextNoteId(storedRef.current), { tail: [press.x0, press.y0] }));
        redraw();
      }
    };
    const onUp = (e: PointerEvent) => {
      const pr = press;
      if (!pr || e.pointerId !== pr.id) return;
      press = null;
      e.stopPropagation();
      swallow = true;
      setPressing(false);
      const k = keyRef.current;
      if (e.type === 'pointercancel') {
        setLive(null);
        setPending(null);
        redraw();
        return;
      }
      const p = pos(e);
      if (pr.kind === 'drag') {
        if (!pr.moved) return;
        const next = dragNote(pr.note, pr.handle, pr.box, p.x - pr.x0, p.y - pr.y0, laid.current?.d.source);
        if (next === pr.note) setLive(null);
        else {
          setLive(next);
          putNoteIn(k, next, 'move');
        }
        redraw();
        return;
      }
      const id = nextNoteId(storedRef.current);
      if (pr.tool === 'marker') {
        const l = laid.current;
        const src = l?.d.source;
        if (!l || !src) return;
        const style = l.d.style?.traces ?? {};
        const ids = (l.d.traces ?? []).filter((q) => q.panel === pr.panel.id && !style[q.id]?.hidden).map((q) => q.id);
        const m = markerAt(pr.panel, pr.x0, pr.y0, ids, src, id);
        if (m) {
          addNoteTo(k, m);
          selectNote(k, m.id);
        }
        return;
      }
      const n = pr.tool === 'text'
        ? newNote('textbox', pr.panel, pr.x0, pr.y0, id)
        : pr.moved
          ? newNote('arrow', pr.panel, p.x, p.y, id, { tail: [pr.x0, pr.y0] })
          : newNote('arrow', pr.panel, pr.x0, pr.y0, id);
      if (!n) {
        setPending(null);
        return;
      }
      setPending(n);
      redraw();
      const at = n.kind === 'arrow' ? { x: pr.moved ? pr.x0 : pr.x0 - 48, y: (pr.moved ? pr.y0 : pr.y0 - 36) - 30 } : { x: pr.x0, y: pr.y0 - 14 };
      openEditor(el, n, true, at.x, at.y);
    };
    const onClick = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const onDbl = (e: MouseEvent) => {
      const l = laid.current;
      const p = pos(e);
      if (!l || noteTool(getTool())) {
        if (l && noteTool(getTool())) e.stopPropagation();
        return;
      }
      const hit = noteHit(l.NL, p.x, p.y);
      if (!hit) return;
      e.stopPropagation();
      e.preventDefault();
      const note = shownRef.current.find((n) => n.id === hit.id);
      const b = l.NL.boxes.find((q) => q.id === hit.id);
      if (!note || !b) return;
      const r = b.rect;
      openEditor(el, note, false, r ? r.x : b.ax, (r ? r.y : b.ay) - 2);
    };
    const onLeave = () => setCursor(false);

    // K14 (BL434): the notes by keyboard while the box has the focus.
    let fresh = false;
    let burst: { start: InlNote; box: NoteBox; cur: InlNote; dx: number; dy: number } | null = null;
    const endBurst = () => {
      const b = burst;
      burst = null;
      if (!b || b.cur === b.start) return;
      putNoteIn(keyRef.current, b.cur, 'move');
    };
    const say = (id: string) => {
      const ids = laid.current?.NL.boxes.map((q) => q.id) ?? [];
      const n = shownRef.current.find((q) => q.id === id);
      if (!n) return;
      const what = tRef.current(NOTE_KIND_KEYS[n.kind] as 'inl.ann.text');
      const text = n.kind === 'marker' ? '' : n.text ? ` "${n.text.slice(0, 60)}"` : '';
      setSaid(tRef.current(n.kind === 'marker' ? 'inl.ann.kbSelMarker' : 'inl.ann.kbSel', { what: `${what}${text}`, i: ids.indexOf(id) + 1, n: ids.length }));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.target !== el || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      const l = laid.current;
      if (!l) return;
      const k = keyRef.current;
      const s = selectedNote();
      const cur = s && s.key === k ? s.id : null;
      if (e.key === 'Tab') {
        const next = nextNote(l.NL.boxes.map((q) => q.id), cur, e.shiftKey, fresh);
        fresh = false;
        if (next === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        endBurst();
        selectNote(k, next);
        if (next) say(next);
        else setSaid('');
        return;
      }
      fresh = false;
      if (!cur) return;
      const box = l.NL.boxes.find((q) => q.id === cur);
      const note = shownRef.current.find((q) => q.id === cur);
      if (!box || !note) return;
      if (e.key === 'Enter' || e.key === 'F2') {
        e.preventDefault();
        e.stopPropagation();
        endBurst();
        const r = box.rect;
        openEditor(el, note, false, r ? r.x : box.ax, (r ? r.y : box.ay) - 2);
        return;
      }
      const dir = NOTE_ARROWS[e.key];
      if (!dir) return;
      e.preventDefault();
      e.stopPropagation();
      const step = noteStep(e.shiftKey);
      if (!burst || burst.cur.id !== cur) {
        endBurst();
        burst = { start: note, box, cur: note, dx: 0, dy: 0 };
      }
      const b = burst;
      const src = l.d.source;
      if (b.start.kind === 'marker' && b.cur.kind === 'marker') {
        if (dir[0]) {
          const code = src ? stepCode(src, b.cur.trace, b.cur.code, dir[0], step) : null;
          if (code === null) return;
          b.cur = { ...b.cur, code };
        } else {
          b.dy += dir[1] * step;
          const lab = dragNote(b.start, 'label', b.box, 0, b.dy, src);
          b.cur = lab.kind === 'marker' ? { ...lab, code: b.cur.code } : lab;
        }
      } else {
        b.dx += dir[0] * step;
        b.dy += dir[1] * step;
        b.cur = dragNote(b.start, 'body', b.box, b.dx, b.dy, src);
      }
      setLive(b.cur);
      redraw();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (NOTE_ARROWS[e.key]) endBurst();
    };
    const onFocus = () => {
      fresh = true;
    };
    const onBlur = () => {
      fresh = false;
      endBurst();
    };
    const cap = { capture: true };
    el.addEventListener('pointerdown', onDown, cap);
    el.addEventListener('pointermove', onMove, cap);
    el.addEventListener('pointerup', onUp, cap);
    el.addEventListener('pointercancel', onUp, cap);
    el.addEventListener('click', onClick, cap);
    el.addEventListener('dblclick', onDbl, cap);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('keydown', onKey, cap);
    el.addEventListener('keyup', onKeyUp, cap);
    el.addEventListener('focus', onFocus);
    el.addEventListener('blur', onBlur);
    return () => {
      endBurst();
      el.removeEventListener('keydown', onKey, cap);
      el.removeEventListener('keyup', onKeyUp, cap);
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('pointerdown', onDown, cap);
      el.removeEventListener('pointermove', onMove, cap);
      el.removeEventListener('pointerup', onUp, cap);
      el.removeEventListener('pointercancel', onUp, cap);
      el.removeEventListener('click', onClick, cap);
      el.removeEventListener('dblclick', onDbl, cap);
      el.removeEventListener('pointerleave', onLeave);
    };
  }

  /** The editor's text kept (Enter, or the focus leaving) or dropped (Escape; empty text on a new or edited box). */
  const finish = (text: string | null) => {
    const ed = editing;
    setEditing(null);
    setPending(null);
    redraw();
    if (!ed || text === null) return;
    const n = ed.note;
    const v = text.replace(/\s+$/, '');
    if (ed.isNew) {
      if (n.kind === 'textbox' && !v.trim()) return;
      addNoteTo(key, { ...n, text: v } as InlNote);
      selectNote(key, n.id);
      if (getTool() !== 'select') setTool('select');
      return;
    }
    const old = n.text ?? '';
    if (v === old || (n.kind === 'textbox' && !v.trim())) return;
    putNoteIn(key, (n.kind === 'marker' && !v.trim() ? { ...n, text: undefined } : { ...n, text: v }) as InlNote, 'edit');
  };

  // A colour being picked shows at once and is committed once the picking pauses (one undo entry).
  const colourTimer = useRef<{ id: number; note: InlNote } | null>(null);
  const flushColour = () => {
    const c = colourTimer.current;
    if (!c) return;
    window.clearTimeout(c.id);
    colourTimer.current = null;
    putNoteIn(keyRef.current, c.note, 'edit');
  };
  useEffect(() => () => flushColour(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const recolour = (n: InlNote, hex: string) => {
    const next = { ...n, color: hex } as InlNote;
    if (colourTimer.current) window.clearTimeout(colourTimer.current.id);
    colourTimer.current = { id: window.setTimeout(flushColour, COLOUR_MS), note: next };
    setLive(next);
    redraw();
  };

  const selNote = selected ? shown.find((n) => n.id === selected) ?? null : null;
  // The colour a note has without its own: the ink, or a marker's trace colour.
  const ink = (selNote?.kind === 'marker' ? laid.current?.d.source?.at(selNote.trace, selNote.code)?.colour : undefined) ?? laid.current?.d.th.ink ?? '#1b2330';
  const overlay = (
    <>
      {editing && <NoteEditor editing={editing} onDone={finish} />}
      {selNote && anchor && !editing && !pressing && (
        <NotePopover
          key={selNote.id}
          note={selNote}
          ink={ink}
          x={anchor.x}
          y={anchor.y}
          onColour={(hex) => recolour(selNote, hex)}
          onSize={(size) => {
            flushColour();
            putNoteIn(key, { ...selNote, fontSize: size ?? undefined } as InlNote, 'edit');
          }}
          onEdit={() => {
            const el = opts.wrap.current;
            const b = laid.current?.NL.boxes.find((q) => q.id === selNote.id);
            if (el && b) openEditor(el, selNote, false, b.rect ? b.rect.x : b.ax, (b.rect ? b.rect.y : b.ay) - 2);
          }}
        />
      )}
      <NoteOrphans chartKey={key} />
      <span className={sh.srOnly} role="status" aria-live="polite" data-testid="inl-ann-said">{selected ? said : ''}</span>
    </>
  );
  return { draw, skip, overlay };
}
