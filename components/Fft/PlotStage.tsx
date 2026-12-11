// The plot stage: the plot drawn through the plotter's scene (U2a-3a: lib/fft/plot/scene.ts through ./useScene), its
// toolbar part (PlotToolbar, a portal into the shell's toolbar row), the view bar, the Export button (E1d-1: it opens
// the Export dialog, ./export/ExportButton), the readout on the
// status line and the Window figures in the dock (U1c-2b); the Compare overlays on the Spectrum view (U1c-3a). U2b-2
// (P49): split by concern — the size (./usePlotSize), the gestures (./usePlotView, ./usePlotPointer, ./usePlotKeys),
// the hover outside React (./usePlotHover), the legend (./PlotLegend), the view bar and the Export button;
// this file builds the scene for the view and draws it. U3c: the pinned markers (./usePlotMarkers) and the
// band chips (./PlotChips; X2d-1: the automatic choices' chips at the lower right, ./AutoChips through ./lazy; U4d-1: the headline figures are the strip above the plot, ./HeadlineStrip). U8c-2 (D42): the
// callouts' grip (lib/fft/plot/labelMarks.ts `labelGrip`, in the scene chunk) and `data-labels` for the harness. U8d-2a
// (D43): the notes part (./notes/NotesLayer through ./lazy `notesPart`: the notes' grip after the callouts', the editor).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { PlotTabId } from '../../lib/fft/types';
import type { LabelHost, ViewScene } from '../../lib/fft/plot/scene';
import type { PressGrip } from './usePlotPointer';
import { useStore } from './fftStore';
import { usePlotScene } from './usePlotScene';
import PlotViewBar from './PlotViewBar';
import PlotLegend from './PlotLegend';
import ExportButton from './export/ExportButton';
import { usePlotView, type PlotViewApi, type ViewPainter } from './usePlotView';
import { usePlotHover, type HoverSource } from './usePlotHover';
import { usePlotCursors, type CursorSource } from './usePlotCursors';
import { usePlotTouch } from './usePlotTouch';
import { usePlotMarkers } from './usePlotMarkers';
import PlotChips from './PlotChips';
import { usePlotSize } from './usePlotSize';
import { useCommitCount } from './commitCount';
import styles from '../../styles/Fft.module.css';
import p from '../../styles/FftPlot.module.css';
import { AutoChips, WindowFigures, notesPart, type NotesPart } from './lazy';
import { into } from './portal';
import PlotToolbar from './PlotToolbar';
import { usePlotLive } from './usePlotLive';
import { useKeyActions } from './useFftKeys';
import { plotSummary } from '../../lib/fft/plotSummary';
import type { Words } from '../../lib/fft/resultsWords';
import type { PlotStageProps } from './plotStageTypes';

export type { PlotHosts, PlotStageProps, WindowViewId } from './plotStageTypes';

export default function PlotStage(props: PlotStageProps) {
  const { result, plotTab, plotTheme, windowView, windowAtF0, hosts, overlays } = props;
  useCommitCount('PlotStage');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  // P10 (U1c-1): in the shell the plot fills the stage, so its height follows the stage too; alone it keeps the old
  // proportion (0.62 of the width, 320–540 px).
  const { width: canvasW, height: boxH } = usePlotSize(wrapRef);
  const canvasH = hosts ? Math.max(200, boxH) : Math.max(320, Math.min(540, Math.round(canvasW * 0.62)));
  const isCzt = result.setup.estimator === 'czt';
  const onSpectrum = plotTab === 'spectrum';
  const { t, locale } = useI18n();
  const { baseView, scene, view, legend, sceneMod, failed, shade, words, hidden, plotArea } = usePlotScene(props, canvasW, canvasH);

  // U2b-1: the gestures draw a scene for their limits outside React (one per animation frame).
  const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const draws = useRef(0);
  const marks = (s: ViewScene) => {
    const w = wrapRef.current;
    if (!w) return;
    w.dataset.drawn = String(++draws.current);
    w.dataset.xlim = s.figure.xLim ? `${s.figure.xLim[0]},${s.figure.xLim[1]}` : '';
    const y = s.figure.yRightLim ?? s.figure.yLeftLim;
    w.dataset.ylim = y ? `${y[0]},${y[1]}` : '';
    w.dataset.zoomed = s.limits ? '1' : '0';
    // U3b: the cursors follow every drawn scene (a gesture's frames too); U3c: the selected marker's ring too.
    cursors.draw(s);
    pinMarks.draw(s);
  };
  const freqAxis = plotTab === 'spectrum' || plotTab === 'intnoise';
  const painter = useRef<ViewPainter | null>(null);
  painter.current = sceneMod
    ? {
        tab: plotTab,
        scene,
        frame: sceneMod.sceneFrame,
        geo: sceneMod,
        targets: freqAxis ? { tone: { f0: result.tone.freqHz, df: result.spectrum.df }, band: result.setup.band } : null,
        fitY: sceneMod.fitYLim,
        paint: (limits, labels) => {
          const ctx = canvasRef.current?.getContext('2d');
          if (!ctx) return null;
          const s = sceneMod.sceneWithView(result, labels ? { ...baseView, labels } : baseView, limits, words, canvasW, canvasH, sceneMod.plotStyle(plotTheme), plotArea.current);
          plotArea.current = s.plot;
          sceneMod.drawScene(ctx, s, canvasW, canvasH, dpr, shade);
          marks(s);
          return s;
        },
      }
    : null;

  // U2b-2: the hover reads through these (renewed every render); a pointer move never renders.
  const pvRef = useRef<PlotViewApi | null>(null);
  const hoverSrc = useRef<HoverSource>(null as unknown as HoverSource);
  hoverSrc.current = {
    mod: sceneMod,
    scene,
    result,
    view,
    words,
    shade,
    busy: () => pvRef.current?.busy() ?? false,
    text: { empty: t('fft.plot.hoverEmpty'), peak: t('fft.hover.peak'), bin: t('fft.hover.bin'), pin: t('fft.marker.badgeTip') },
  };
  const hover = usePlotHover(hoverSrc, canvasRef);
  // U3b: cursors A and B outside React (./usePlotCursors); their numbers are CursorReadout's.
  const cursorSrc = useRef<CursorSource>(null as unknown as CursorSource);
  cursorSrc.current = { mod: sceneMod, result, view, words, shade, on: freqAxis };
  const cursors = usePlotCursors(cursorSrc, canvasRef, hover);
  // U3c: pinning (M, a hover badge's click), selecting and removing the pinned markers the figure draws.
  const pinMarks = usePlotMarkers(cursorSrc, canvasRef, hover);
  // U8c-2: the callouts' grip, made with the scene chunk; it reads the page through `labelHost`.
  const store = useStore();
  const labelGrip = useRef<PressGrip | null>(null);
  const noteGrip = useRef<PressGrip | null>(null);
  // X2b-1a: Delete (and Backspace) removes the selected note (the notes part's `del`), else the selected marker, else
  // the active cursor: the page's router (./useFftKeys.ts) runs this one action.
  const noteDel = useRef<(() => boolean) | null>(null);
  useKeyActions({ 'edit.delete': () => noteDel.current?.() || pinMarks.del() || cursors.del() });
  const labelHost = useRef<LabelHost>(null as unknown as LabelHost);
  useEffect(() => {
    const c = canvasRef.current;
    if (!sceneMod || !c) return;
    const g = (labelGrip.current = sceneMod.labelGrip(labelHost, c));
    return () => {
      g.dispose();
      labelGrip.current = null;
    };
  }, [sceneMod]);
  const pv = usePlotView(painter, wrapRef, canvasRef, boxRef, hintRef, hover.clear, cursors.grip, [labelGrip, noteGrip]);
  // U8d-2a: the notes part, at once for Text, Arrow or a document with notes, else when the page is idle.
  const [notes, setNotes] = useState<NotesPart | null>(null);
  const notesNow = pv.tool === 'text' || pv.tool === 'arrow' || !!baseView.notes?.length;
  useEffect(() => (sceneMod && !notes ? notesPart(notesNow, setNotes) : undefined), [sceneMod, notes, notesNow]);
  pvRef.current = pv;
  labelHost.current = {
    on: () => freqAxis && pv.tool === 'pointer',
    scene,
    tab: plotTab === 'intnoise' ? 'intnoise' : 'spectrum',
    record: baseView.labels,
    paint: (labels) => painter.current?.paint(scene?.limits ?? null, labels),
    dispatch: store.dispatch,
  };
  // U5b-1: touch on the plot (long press for A, double tap Fit; one and two fingers through the view hook).
  const cueRef = useRef<HTMLDivElement | null>(null);
  const touch = usePlotTouch({
    handlers: pv.handlers,
    press: pv.press,
    fit: pv.fitAt,
    cursorsOn: () => cursorSrc.current.on,
    place: cursors.placeAtPx,
    hover,
    cueRef,
  });

  // The plot's wait (CLAUDE.md "Every wait is shown"): a spectrum is here before the scene; nothing for 150 ms.
  const [busyShown, setBusyShown] = useState(false);
  useEffect(() => {
    if (scene) return;
    const id = window.setTimeout(() => setBusyShown(true), 150);
    return () => {
      window.clearTimeout(id);
      setBusyShown(false);
    };
  }, [scene]);

  // Drawn in the commit (layout effect), so the frame after a new result already shows its plot (or, while a gesture
  // runs, the gesture's view for it); the hover then reads the new scene where the pointer is.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = Math.round(canvasW * dpr);
    canvas.height = Math.round(canvasH * dpr);
    canvas.style.width = hosts ? '100%' : `${canvasW}px`;
    canvas.style.height = hosts ? '100%' : `${canvasH}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx || !scene || !sceneMod) return;
    const live = pv.liveLimits();
    if (live !== undefined && painter.current) painter.current.paint(live);
    else {
      sceneMod.drawScene(ctx, scene, canvasW, canvasH, dpr, shade);
      marks(scene);
    }
    pv.drawn();
    hover.refresh();
    // `pv`, `hover` and `marks` read refs; the picture depends on these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, sceneMod, canvasW, canvasH, shade, hosts, dpr]);

  // U6b-1 (P37): the canvas's name and text alternative (the tone, the rail's headline figures, the harmonics, the
  // keys), renewed with the result, the view or the language; the live region says the cursors' or hover's readout.
  const title = scene?.figure.title ?? '';
  const summary = useMemo(() => plotSummary(result, t as Words, title, t('fft.cursor.canvas')), [result, title, locale]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveRef = useRef<HTMLDivElement>(null);
  usePlotLive(liveRef, hosts?.readout ?? null, t('fft.plot.hoverEmpty'));
  // P38: the plot is the view tabs' panel, except on a phone, where the views are a menu.
  const panel = hosts?.views ? {} : { id: 'fft-plot-panel', role: 'tabpanel', 'aria-labelledby': `fft-plot-tab-${plotTab}` };

  const dock = hosts?.dock;
  const onTab = (tab: PlotTabId) => {
    hover.clear();
    props.onChangePlotTab(tab);
    // U1c-2b: the Window view's figure strip lives in the dock's Window figures tab, so choosing the view opens it there
    // (the dock closes again from its toggle, and stays as the visitor leaves it).
    if (tab === 'window') dock?.show('window');
  };

  return (
    <>
      <section className={`${styles.card} ${hosts ? styles.stageCard : ''}`} aria-label={t('fft.plot.stage')} data-testid="fft-plot-stage">
        {into(hosts?.toolbar, <PlotToolbar
          {...props}
          onTab={onTab}
          viewsHost={hosts?.views ?? null}
          isCzt={isCzt}
          onWindowView={(v) => {
            hover.clear();
            props.onChangeWindowView(v);
          }}
        />)}
        {into(hosts?.exports, <PlotViewBar
          tool={pv.tool}
          onTool={pv.setTool}
          onFit={pv.fit}
          onBack={pv.back}
          onForward={pv.forward}
          onTone={pv.tone}
          onBand={pv.band}
          canTarget={pv.canTarget}
          canBack={pv.canBack}
          canForward={pv.canForward}
        />)}
        {props.toolbarEnd}

        <div
          ref={wrapRef}
          className={`${styles.canvasWrap} ${hosts ? styles.canvasFill : ''}`}
          {...panel}
          data-testid="fft-plot"
          data-tab={plotTab}
          data-view={plotTab === 'window' ? windowView : ''}
          data-scene={scene ? 'ready' : failed ? 'failed' : 'loading'}
          data-series={scene ? scene.traces.filter((s) => s.config.visible).map((s) => s.config.id).join(' ') : ''}
          data-hidden={hidden.join(' ')}
          data-markers={scene ? (scene.figure.markers?.length ?? 0) : 0}
          data-xlim={scene?.figure.xLim ? `${scene.figure.xLim[0]},${scene.figure.xLim[1]}` : ''}
          data-tool={pv.tool}
          data-title={scene?.figure.title ?? ''}
          data-lines={scene ? scene.figure.refLines.map((l) => l.label).join('|') : ''}
          data-area={scene ? `${scene.sub.x},${scene.sub.y},${scene.sub.width},${scene.sub.height}` : ''}
          data-xdomain={scene ? `${scene.layout.xDomain.min},${scene.layout.xDomain.max}` : ''}
          data-xlabel={scene ? (scene.sub.xLabel ?? scene.layout.xLabel) : ''}
          data-ylabel={scene?.sub.yLeftLabel ?? ''}
          data-labels={scene && sceneMod && freqAxis ? sceneMod.labelsText(scene) : ''}
        >
          <canvas
            ref={canvasRef}
            className={`${styles.plotCanvas} ${p.curCanvas}`}
            tabIndex={0}
            role="application"
            aria-label={t('fft.a11y.plot', { title: title || t('fft.plot.stage') })}
            aria-describedby="fft-plot-summary"
            data-testid="fft-canvas"
            {...touch}
            onContextMenu={pv.onContextMenu}
          />
          <div id="fft-plot-summary" hidden data-testid="fft-plot-summary">{summary}</div>
          <div ref={liveRef} className={p.srOnly} role="status" aria-live="polite" aria-atomic="true" data-testid="fft-plot-live" />
          <div ref={cursors.overlayRef} className={p.cursors} hidden data-testid="fft-cursors" aria-hidden="true">
            <span className={p.curBand} />
            <span className={p.curLine} />
            <span className={p.curLine} />
            <span className={p.curDot} />
            <span className={p.curDot} />
            <span className={p.badge} />
            <span className={p.badge} />
            <span className={p.badge} />
            <span className={p.badge} />
          </div>
          <div ref={pinMarks.overlayRef} className={p.cursors} data-testid="fft-pins" aria-hidden="true">
            <span className={p.markSel} hidden data-testid="fft-marker-sel" />
          </div>
          <div ref={hover.overlayRef} className={p.hover} hidden data-testid="fft-hover" aria-hidden="true">
            <span className={p.hoverV} />
            <span className={p.hoverH} />
            <span className={p.hoverDot} />
            <span className={p.badge} />
            <span className={p.badge} />
          </div>
          <div ref={boxRef} className={styles.zoomBox} hidden data-testid="fft-zoom-box" />
          <div ref={cueRef} className={styles.pressCue} hidden data-testid="fft-press-cue" aria-hidden="true" />
          <div ref={hintRef} className={styles.wheelHint} hidden role="status" data-testid="fft-wheel-hint">
            <span data-kind="wheel">{t('fft.view.wheelHint')}</span>
            <span data-kind="drag" hidden>{t('fft.view.dragHint')}</span>
          </div>
          {notes && sceneMod && (
            <notes.default grip={noteGrip} del={noteDel} canvas={canvasRef} scene={scene} mod={sceneMod} view={baseView} tool={pv.tool} setTool={pv.setTool} shade={shade} width={canvasW} height={canvasH} store={store} t={t} />
          )}
          {scene && <PlotChips tab={plotTab} box={{ left: scene.sub.x, bottom: scene.sub.y + scene.sub.height, width: scene.sub.width }} hosts={hosts} />}
          {scene && <AutoChips result={result} box={{ left: scene.sub.x, bottom: scene.sub.y + scene.sub.height, width: scene.sub.width }} hosts={hosts} />}
          {scene && legend && (
            <PlotLegend
              look={legend}
              wanted={scene.legend}
              tab={plotTab}
              area={scene.sub}
              width={canvasW}
              height={canvasH}
              compareIds={onSpectrum && overlays && !isCzt ? overlays.ids : null}
              windowAtF0={windowAtF0}
              onToggleWindowAtF0={props.onToggleWindowAtF0}
            />
          )}
          {!scene && (failed || busyShown) && (
            <div className={styles.plotBusy} role="status" aria-busy={!failed} data-testid="fft-plot-busy">
              {!failed && <span className={styles.lazySpin} aria-hidden="true" />}
              {t(failed ? 'fft.plot.drawFailed' : 'fft.plot.drawing')}
            </div>
          )}
        </div>

        {result.windowView && (dock ? dock.shown && dock.tab === 'window' : plotTab === 'window') &&
          into(dock?.el, <WindowFigures view={result.windowView} references={props.references} />)}

        <div className={`${styles.plotFooter} ${hosts?.readout && hosts.exports ? styles.footerMoved : ''}`}>
          {into(hosts?.readout, <div ref={hover.readoutRef} className={styles.cursorReadout} data-testid="fft-readout" />)}
          {into(hosts?.exports, <ExportButton result={result} view={view} words={words} plotTheme={plotTheme} plotTab={plotTab} />)}
        </div>
      </section>
    </>
  );
}
