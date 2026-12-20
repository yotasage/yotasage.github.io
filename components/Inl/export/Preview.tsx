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
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { figureMake, ownSetup, ownSize, type FigureEnv } from './figureInput';
import { SweepRequests, type SweepProgress } from './inputs/sweep';
import { lookSource } from './look';
import type { Built } from '../../../lib/inl/plot/frameLook';
import type { InlNote } from '../../../lib/inl/plot/annotateForm';
import { sweepRange, sweepTraces } from './figureInput';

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
}

export default function Preview({ figure, look, env, zoom, others, onSource, onBuilt, dpi, hidden }: PreviewProps) {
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
          const lay = m.layoutAtDpi(m.figureLayout(ownSetup(look.setup, figure), ownSize(figure)), dpi);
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
          const made = figureMake(figure, env, lanes);
          if (typeof made === 'string') {
            onBuilt(null);
            setState({ k: 'miss', why: made });
            return;
          }
          // E5b: background none leaves the paper and the plots unpainted (matplotlib's `transparent=True`).
          const clear = look.background === 'none' ? { bg: 'rgba(0,0,0,0)', plot: 'rgba(0,0,0,0)' } : {};
          const theme: ChartTheme = { ...LIGHT_THEME, sans: set.css, mono: set.css, ...clear };
          let src: FigureSource;
          if ('make' in made) src = lookSource(made.make, figure, look, made.size, legendMeasure(theme), legendMore(), { notes: figure.notes as readonly InlNote[], noteOpts: made.notes, seen: (b) => live() && onBuilt(b) });
          else {
            onBuilt(null);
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
  const srcName = figure ? (figure.source.kind === 'sweep' ? t('inl.xt.sweep') : figure.source.name) : '';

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
