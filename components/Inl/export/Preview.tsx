/**
 * E5a (D81, D92): the Export tab's preview of the selected figure, drawn exactly as its file: E2's input for the
 * figure's own source and kind (figureInput.ts, never the Analyser's selection), E3's look (`lookSource`), laid out at
 * the look's page setup (figures.ts `figureLayout`, with the figure's own size when it has one) in the print theme with
 * the publication font, lines scaled as `figureList` does, on a canvas of the printed size at 96 DPI × the device
 * ratio (`data-width-pt`, `data-height-pt`, `data-dpr`; `data-kind`, `data-source`). Fit shrinks it to the room and
 * says the percentage; 100 % is the printed size (the room scrolls). The size line names points, text, and the PNG's
 * pixels and DPI.
 *
 * Waits (D92): a change is drawn once per frame, the newest winning; past 150 ms "Drawing the preview…" shows over the
 * old drawing (kept, dimmed), and the status line has the wait (kind `preview`). A Sweep figure asks the worker for its
 * lanes at the figure's size through its own `SweepRequests` (the Analyser's Sweep never moves), the progress shown. A
 * figure whose source is gone says so, with the sources of its kind to choose from.
 *
 * K19b (BL490): the figure's notes are dragged on the preview (annotate.ts' `noteHit` and `dragNote` on the panels as
 * drawn with the look, in the figure's units; drawn live, one undo entry when let go), and a text note or an arrow is
 * placed where the preview is clicked while `placing` is armed (the Notes section's buttons; Escape cancels). The
 * Notes section's fields stay the keyboard's way (they follow each drag). K27b (BL894): by touch a note is dragged or
 * placed after a press held `HOLD_MS` without moving, and only then is the page's scrolling held back (a non-passive
 * `touchmove`); an ordinary swipe scrolls, with a note under it or while placing too, and a tap places as a click does.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { LIGHT_THEME, type ChartTheme } from '../../../lib/inl/chart/theme';
import type { FigureLayout, FigureSource } from '../../../lib/inl/export/figures';
import type { ExportFigure, ExportLook, SourceRef } from '../../../lib/inl/exportTab/doc';
import { inlWaits } from '../../../lib/inl/waits';
import { registerCanvasFaces } from '../../../lib/plotter/fonts/load';
import { drawDisplayList } from '../../../lib/plotter/scene/canvas';
import { SHOW_AFTER_MS } from '../../../lib/waits/registry';
import { useI18n } from '../../../lib/ui/i18n';
import css from '../../../styles/InlExportTab.module.css';
import { legendMeasure, legendMore } from '../plotLooks';
import { settlingLoad } from './inputs/settling';
import { theoryLoad } from './theory';
import type { FigureEnv } from './figureInput';
import { SweepRequests, type SweepProgress } from './inputs/sweep';
import { lookSource } from './look';
import type { Built } from '../../../lib/inl/plot/frameLook';
import type { InlNote } from '../../../lib/inl/plot/annotateForm';
import { dragNote, newNote, nextNoteId, noteHit, noteLayout, type NoteBox, type NoteHandle, type NoteLayout, type NoteOptions } from '../../../lib/inl/plot/annotate';
import type { ChartPanel } from '../../../lib/inl/plot/frame';
import { followPage } from './pageCodes';
import { figureMake, ownSetup, ownSize, sweepRange, sweepTraces } from './figureInput';

type FiguresMod = typeof import('../../../lib/inl/export/figures');
let figuresMod: Promise<FiguresMod> | null = null;
// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const loadFigures = (): Promise<FiguresMod> => (figuresMod ??= import('../../../lib/inl/export/figures').catch((e: unknown) => {
  figuresMod = null;
  throw e;
}));

export type Zoom = 'fit' | 'full';
const PX_PER_PT = 96 / 72;

interface Drawn {
  lay: FigureLayout;
  /** What was drawn (figure id, kind, source id), for the harness. */
  kind: string;
  source: string;
  dpr: number;
  /** E5b: a hash of the figure and the look drawn, so a check sees each option reach the preview. */
  sig: string;
}

/** FNV-1a of `text`, 8 hex digits. */
function sigOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

type State = { k: 'none' } | { k: 'miss'; why: 'gone' | 'empty' } | { k: 'drawn' } | { k: 'failed'; why: string };

const fmt = (v: number, d = 1) => String(Number(v.toFixed(d)));

export interface PreviewProps {
  figure: ExportFigure | undefined;
  look: ExportLook;
  env: FigureEnv;
  zoom: Zoom;
  /** Other sources of the figure's kind, for a figure whose source is gone. */
  others: readonly SourceRef[];
  onSource(ref: SourceRef): void;
  /** E5b: the figure's plain build (traces, panels, list) each time it is drawn; null for a figure without one. */
  onBuilt(b: Built | null): void;
  /** E5c: the files' DPI over the setup's (the size line names the PNG's pixels as saved). */
  dpi: number | null;
  /** E5c: a code mode shows instead (the drawing is kept, so the Figure panel keeps its traces). */
  hidden?: boolean;
  /** K19b (BL490): a drag let go (`move`) or a note placed (`add`): the figure's notes after it. */
  onNotes?(notes: readonly InlNote[], how: 'move' | 'add'): void;
  /** K19b: a click on a plot places this kind of note (then `onPlaced`); null: a press on a note drags it. */
  placing?: 'textbox' | 'arrow' | null;
  onPlaced?(): void;
  /** The text of a placed text note. */
  newText?: string;
}

/** K19b: what the last drawing laid out, for the pointer: its panels and notes in figure units. */
interface Placed {
  panels: readonly ChartPanel[];
  notes: NoteLayout | null;
  opts: NoteOptions | undefined;
  widthU: number;
  heightU: number;
}

interface Press {
  id: number;
  note: InlNote;
  handle: NoteHandle;
  box: NoteBox;
  x0: number;
  y0: number;
  moved: boolean;
}

/** K27b (BL894): a touch that may become a drag or a placing: held still for `HOLD_MS` it does. */
interface Touch {
  id: number;
  x: number;
  y: number;
  u: { x: number; y: number; pl: Placed };
  timer: number;
}
const HOLD_MS = 450;
/** How far (CSS px) a finger may move and still hold, and how far beside a note it still takes it. */
const HOLD_SLOP = 10;
const FINGER = 14;
/** Where around the finger a note is looked for: under it first. */
const AROUND: readonly (readonly [number, number])[] = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [-0.7, -0.7]];

const insidePanel = (p: ChartPanel, x: number, y: number) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h;

export default function Preview({ figure: given, look, env, zoom, others, onSource, onBuilt, dpi, hidden, onNotes, placing = null, onPlaced, newText = '' }: PreviewProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const roomRef = useRef<HTMLDivElement | null>(null);
  const sweep = useRef<SweepRequests | null>(null);
  const gen = useRef(0);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [state, setState] = useState<State>({ k: 'none' });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<SweepProgress | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  // K19b (BL490): the notes while a drag runs (drawn in place of the figure's), the press, the last layout, the hover.
  const [live, setLive] = useState<readonly InlNote[] | null>(null);
  const press = useRef<Press | null>(null);
  const placed = useRef<Placed | null>(null);
  const [over, setOver] = useState<NoteHandle | null>(null);
  // K27b (BL894): the touch waiting to be a hold, and whether one is held (the page does not scroll then).
  const touch = useRef<Touch | null>(null);
  const holding = useRef(false);
  const [held, setHeld] = useState<'drag' | 'place' | null>(null);
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const stop = (e: TouchEvent) => {
      if (holding.current && e.cancelable) e.preventDefault();
    };
    // The long press's own menu, which would end the touch.
    const menu = (e: Event) => {
      if (touch.current || holding.current) e.preventDefault();
    };
    cv.addEventListener('touchmove', stop, { passive: false });
    cv.addEventListener('contextmenu', menu);
    return () => {
      cv.removeEventListener('touchmove', stop);
      cv.removeEventListener('contextmenu', menu);
      if (touch.current) window.clearTimeout(touch.current.timer);
    };
  }, []);
  // K23: an ADC figure with the page's codes, when it follows them (`env` is a new one when they change).
  const figure = useMemo(() => given && followPage(live ? { ...given, notes: live } : given, env.adc), [given, live, env]);
  useEffect(() => {
    setLive(null);
    press.current = null;
  }, [given]);
  useEffect(() => {
    if (!placing) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onPlaced?.();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [placing, onPlaced]);

  // The room the preview has, for Fit.
  useLayoutEffect(() => {
    const el = roomRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setRoom({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Drawn once per frame with the newest change; the old drawing stays until the new one is ready.
  useEffect(() => {
    const my = ++gen.current;
    if (!figure) {
      setState({ k: 'none' });
      setBusy(false);
      return;
    }
    let wait: ReturnType<typeof inlWaits.begin> | null = null;
    const slow = window.setTimeout(() => {
      if (gen.current === my) setBusy(true);
    }, SHOW_AFTER_MS);
    const live = () => gen.current === my;
    const raf = requestAnimationFrame(() => {
      wait = inlWaits.begin({ kind: 'preview', name: figure.name });
      void (async () => {
        try {
          const m = await loadFigures();
          const lay = m.layoutAtDpi(m.figureLayout(ownSetup(look.setup, figure, look), ownSize(figure, look)), dpi);
          const set = await m.pubFont(lay.font);
          await registerCanvasFaces(set);
          if (!live()) return;
          let lanes = null;
          if (figure.source.kind === 'sweep' && env.x.logs?.logs.length) {
            sweep.current ??= new SweepRequests();
            setProgress({ done: 0, of: 3 });
            lanes = await sweep.current.lanes(env.x, {
              traces: sweepTraces(figure.options),
              range: sweepRange(figure.options),
              width: lay.widthU,
              height: lay.heightU,
              t,
              onProgress: (p) => {
                if (!live()) return;
                setProgress(p);
                wait?.progress(p.done / p.of);
              },
            });
            if (!live()) return;
            setProgress(null);
          }
          // K19c (BL478): a theory figure's data and words, loaded once per module (inside this wait).
          if (figure.source.kind === 'theory') {
            await theoryLoad([figure.kind]);
            if (!live()) return;
          }
          // K27c (BL891): one step's settling from the core.
          await settlingLoad(env.x, figure);
          if (!live()) return;
          const made = figureMake(figure, env, lanes, look);
          if (typeof made === 'string') {
            onBuilt(null);
            setState({ k: 'miss', why: made });
            return;
          }
          // E5b: background none leaves the paper and the plots unpainted (matplotlib's `transparent=True`).
          const clear = look.background === 'none' ? { bg: 'rgba(0,0,0,0)', plot: 'rgba(0,0,0,0)' } : {};
          const theme: ChartTheme = { ...LIGHT_THEME, sans: set.css, mono: set.css, ...clear };
          let src: FigureSource;
          if ('make' in made) {
            const opts = made.notes;
            src = lookSource(made.make, figure, look, made.size, legendMeasure(theme), legendMore(), {
              notes: figure.notes as readonly InlNote[],
              noteOpts: opts,
              seen: (b) => live() && onBuilt(b),
              placed: (panels, notes) => {
                if (live()) placed.current = { panels, notes, opts, widthU: lay.widthU, heightU: lay.heightU };
              },
            });
          } else {
            // K27b (BL803): a theory figure's panels, for its notes (its build draws them); no traces to look at.
            const panels = made.panels?.(lay.widthU, lay.heightU);
            const notes = figure.notes as readonly InlNote[];
            placed.current = panels ? { panels, notes: notes.length ? noteLayout(notes, panels, theme) : null, opts: undefined, widthU: lay.widthU, heightU: lay.heightU } : null;
            onBuilt(panels ? { panels, traces: [], list: { width: lay.widthU, height: lay.heightU, items: [] } } : null);
            const plain = made.build;
            src = { size: made.size, build: (th, s) => plain(th, s.width, s.height) };
          }
          const list = m.figureList(src, theme, lay);
          const cv = canvasRef.current;
          const ctx = cv?.getContext('2d');
          if (!cv || !ctx || !live()) return;
          const dpr = window.devicePixelRatio || 1;
          cv.width = Math.max(1, Math.round(lay.widthPt * PX_PER_PT * dpr));
          cv.height = Math.max(1, Math.round(lay.heightPt * PX_PER_PT * dpr));
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, cv.width, cv.height);
          if (look.background !== 'none') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, cv.width, cv.height);
          }
          ctx.setTransform(cv.width / list.width, 0, 0, cv.height / list.height, 0, 0);
          drawDisplayList(ctx, list);
          setDrawn({ lay, kind: figure.kind, source: figure.source.id, dpr, sig: sigOf(JSON.stringify([figure, look])) });
          setState({ k: 'drawn' });
        } catch (e) {
          if (live()) setState({ k: 'failed', why: e instanceof Error ? e.message : String(e) });
        } finally {
          // A drawing done before the wait shows must not have it shown after (E5b: it stayed "drawing").
          window.clearTimeout(slow);
          wait?.end();
          wait = null;
          if (live()) {
            setBusy(false);
            setProgress(null);
          }
        }
      })();
    });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(slow);
      wait?.end();
    };
  }, [figure, look, env, t, onBuilt, dpi]);

  useEffect(() => () => sweep.current?.cancel(), []);

  const lay = drawn?.lay;
  const shown = state.k === 'drawn' && !!lay;
  const cssW = lay ? lay.widthPt * PX_PER_PT : 0;
  const cssH = lay ? lay.heightPt * PX_PER_PT : 0;
  const PAD = 32;
  const fit = lay && zoom === 'fit' ? Math.min(1, Math.max(0.05, (room.w - PAD) / cssW), Math.max(0.05, (room.h - PAD) / cssH)) : 1;
  const pct = Math.round(fit * 100);
  const srcName = figure ? (figure.source.kind === 'sweep' ? t('inl.xt.sweep') : figure.source.kind === 'theory' ? t('inl.xt.theory') : figure.source.name) : '';

  // K19b (BL490): the pointer in the figure's units.
  const unitsOf = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pl = placed.current;
    const r = e.currentTarget.getBoundingClientRect();
    if (!pl || !(r.width > 0) || !(r.height > 0)) return null;
    return { x: ((e.clientX - r.left) * pl.widthU) / r.width, y: ((e.clientY - r.top) * pl.heightU) / r.height, pl };
  };
  const editable = shown && !!onNotes && !!given && !busy;
  type At = { x: number; y: number; pl: Placed };
  /** Places the armed note at `u`; false off the panels. */
  const placeAt = (u: At): boolean => {
    if (!placing || !given) return false;
    const notes = given.notes as readonly InlNote[];
    const p = u.pl.panels.find((q) => insidePanel(q, u.x, u.y));
    const n = p ? newNote(placing, p, u.x, u.y, nextNoteId(notes), { text: placing === 'textbox' ? newText : '' }) : null;
    if (!n) return false;
    onNotes?.([...notes, n], 'add');
    onPlaced?.();
    return true;
  };
  /** Takes the note at `u` (within `slop` units of it) for a drag by pointer `id`; false when none is there. */
  const take = (u: At, id: number, slop = 0): boolean => {
    const L = u.pl.notes;
    if (!L || !given) return false;
    for (const [dx, dy] of slop ? AROUND : AROUND.slice(0, 1)) {
      const hit = noteHit(L, u.x + dx * slop, u.y + dy * slop);
      const note = hit && (given.notes as readonly InlNote[]).find((n) => n.id === hit.id);
      const box = hit && L.boxes.find((b) => b.id === hit.id);
      if (!hit || !note || !box) continue;
      press.current = { id, note, handle: hit.handle, box, x0: u.x, y0: u.y, moved: false };
      return true;
    }
    return false;
  };
  const letGo = () => {
    if (touch.current) window.clearTimeout(touch.current.timer);
    touch.current = null;
    holding.current = false;
    setHeld(null);
  };
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!editable || e.button !== 0 || !given) return;
    const u = unitsOf(e);
    if (!u) return;
    if (e.pointerType === 'touch') {
      // A second finger is a pinch or a scroll, not a hold.
      if (touch.current || holding.current || !e.isPrimary) {
        if (!holding.current) letGo();
        return;
      }
      if (!placing && !(given.notes as readonly InlNote[]).length) return;
      const slop = (FINGER * u.pl.widthU) / Math.max(1, e.currentTarget.getBoundingClientRect().width);
      const id = e.pointerId;
      const timer = window.setTimeout(() => {
        const how = touch.current?.id !== id ? null : holdRef.current(u, id, slop);
        touch.current = null;
        if (!how) return;
        holding.current = true;
        setHeld(how);
      }, HOLD_MS);
      touch.current = { id, x: e.clientX, y: e.clientY, u, timer };
      return;
    }
    if (placing) {
      e.preventDefault();
      placeAt(u);
      return;
    }
    if (!take(u, e.pointerId)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  // The newest notes and placing when the hold is over (a drawing may have come between).
  const holdRef = useRef<(u: At, id: number, slop: number) => 'drag' | 'place' | null>(() => null);
  holdRef.current = (u, id, slop) => {
    if (!editable) return null;
    if (placing) return placeAt(u) ? 'place' : null;
    return take(u, id, slop) ? 'drag' : null;
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const tc = touch.current;
    if (tc && tc.id === e.pointerId && Math.hypot(e.clientX - tc.x, e.clientY - tc.y) > HOLD_SLOP) letGo();
    const u = unitsOf(e);
    if (!u) return;
    const pr = press.current;
    if (!pr || pr.id !== e.pointerId || !given) {
      if (editable && !placing && e.pointerType !== 'touch') {
        const h = u.pl.notes ? noteHit(u.pl.notes, u.x, u.y) : null;
        if ((h?.handle ?? null) !== over) setOver(h?.handle ?? null);
      }
      return;
    }
    const dx = u.x - pr.x0;
    const dy = u.y - pr.y0;
    if (!pr.moved && Math.hypot(dx, dy) < 2) return;
    pr.moved = true;
    const next = dragNote(pr.note, pr.handle, pr.box, dx, dy, u.pl.opts?.source);
    setLive((given.notes as readonly InlNote[]).map((n) => (n.id === pr.note.id ? next : n)));
  };
  const up = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const tc = touch.current;
    if (tc && tc.id === e.pointerId) {
      letGo();
      // A tap (no swipe, no hold) places, as a click does.
      if (placing) placeAt(tc.u);
      return;
    }
    if (e.pointerType === 'touch') letGo();
    const pr = press.current;
    if (!pr || pr.id !== e.pointerId) return;
    press.current = null;
    if (pr.moved && live) onNotes?.(live, 'move');
    else setLive(null);
  };
  const cancelDrag = () => {
    letGo();
    press.current = null;
    setLive(null);
  };
  const cursor = !editable ? undefined : placing ? 'crosshair' : over === 'tip' || over === 'tail' ? 'crosshair' : over ? 'move' : undefined;

  return (
    <section className={css.preview} aria-label={figure ? t('inl.xt.previewOf', { name: figure.name }) : t('inl.xt.noSelection')} data-testid="inl-xt-preview" data-state={busy ? 'drawing' : state.k} data-zoom={zoom} hidden={hidden}>
      <div ref={roomRef} className={css.room} data-zoom={zoom}>
        <div className={css.page} hidden={!shown} data-busy={busy ? '' : undefined} data-bg={look.background} style={shown ? { width: cssW * fit, height: cssH * fit } : undefined}>
          <canvas
            ref={canvasRef}
            className={css.canvas}
            role="img"
            aria-label={figure ? t('inl.xt.previewOf', { name: figure.name }) : ''}
            data-testid="inl-xt-canvas"
            data-kind={drawn?.kind}
            data-source={drawn?.source}
            data-width-pt={lay ? fmt(lay.widthPt, 3) : undefined}
            data-height-pt={lay ? fmt(lay.heightPt, 3) : undefined}
            data-dpr={drawn?.dpr}
            data-sig={drawn?.sig}
            data-placing={placing ?? undefined}
            data-notes={figure ? (figure.notes as readonly InlNote[]).length : undefined}
            data-held={held ?? undefined}
            style={cursor ? { cursor } : undefined}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={cancelDrag}
            onLostPointerCapture={(e) => press.current?.id === e.pointerId && up(e as unknown as ReactPointerEvent<HTMLCanvasElement>)}
          />
        </div>
        {!figure && <p className={css.empty}>{t('inl.xt.noSelection')}</p>}
        {figure && state.k === 'miss' && (
          <div className={css.miss} data-testid="inl-xt-miss" data-why={state.why}>
            <p>{t(state.why === 'gone' ? 'inl.xt.gone' : 'inl.xt.empty', { source: srcName })}</p>
            {state.why === 'gone' && others.length > 0 && (
              <div className={css.missChoices} role="group" aria-label={t('inl.xt.another')}>
                <span>{t('inl.xt.another')}:</span>
                {others.map((r) => (
                  <button key={`${r.kind}:${r.id}`} type="button" className={css.chip} onClick={() => onSource(r)} data-testid="inl-xt-other">
                    {r.kind === 'sweep' ? t('inl.xt.sweep') : r.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {figure && state.k === 'failed' && (
          <p className={css.miss} role="alert" data-testid="inl-xt-failed">
            {t('inl.xt.failed', { why: state.why })}
          </p>
        )}
        {placing && shown && (
          <p className={css.placeHint} role="status" data-testid="inl-xt-place-hint">
            {t(placing === 'arrow' ? 'inl.xt.placeArrowHint' : 'inl.xt.placeTextHint')}
          </p>
        )}
        {held === 'drag' && shown && (
          <p className={css.placeHint} role="status" data-testid="inl-xt-drag-hint">
            {t('inl.xt.dragHint')}
          </p>
        )}
        {busy && (
          <p className={css.drawing} role="status" data-testid="inl-xt-drawing">
            {progress ? t('inl.xt.sweepWait', { done: progress.done, of: progress.of }) : t('inl.xt.drawing')}
            {progress && <progress className={css.bar} max={progress.of} value={progress.done} />}
          </p>
        )}
      </div>
      {shown && lay && (
        <p className={css.sizeLine} data-testid="inl-xt-size" data-png={`${lay.pngW}x${lay.pngH}`} data-dpi={Math.round(lay.dpi)}>
          <span>{t('inl.xt.sizeLine', { w: fmt(lay.widthPt), h: fmt(lay.heightPt), text: fmt(lay.ptPerUnit * 10), pw: lay.pngW, ph: lay.pngH, dpi: Math.round(lay.dpi) })}</span>
          <span className={css.scaleNote} data-testid="inl-xt-scale" data-pct={pct}>
            {pct < 100 ? t('inl.xt.scaled', { pct }) : t('inl.xt.printed')}
          </span>
        </p>
      )}
    </section>
  );
}
