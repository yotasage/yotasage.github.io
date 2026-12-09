/**
 * P6c-2 (D54, D55): the dialog "Figure for publication…", the part `figExport` (FigureButton.tsx), for the figure in
 * a slot (figureRegistry.ts): the plotter's ExportSetupFields (imported unchanged, its words registered by
 * lib/ui/i18nRegister/plotterExport.ts) with the setup shared with the plotter through `loadSetup`/`saveSetup`
 * (`ys.plotter.exportSetup.v1`; Reset is the fields' own, back to the Default), a preview that is the PNG's drawing
 * at 96 DPI × the device's pixel ratio at its printed size (the same list as the files, lib/inl/export/pubFigure.ts;
 * shrunk by CSS to fit the dialog where it must, and then said so), and the files: PNG at the setup's DPI (pHYs),
 * SVG, PDF, the Python script, a ZIP of all five and the script copied. Every file's wait is on the status line
 * (`inl.wait.export`) and, after 150 ms, in the dialog; the ZIP's counts its files. The focus moves in on opening
 * and goes back to the opener on Escape or Close (useDialogFocus).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import '../../lib/inl/plot/restyle';
import '../../lib/ui/i18nRegister/inlFig';
import '../../lib/ui/i18nRegister/plotterExport';
import { useI18n } from '../../lib/ui/i18n';
import { type ExportSetup, isDefaultSetup, loadSetup, saveSetup } from '../../lib/plotter/exportPresets';
import { triggerDownload } from '../../lib/plotter/exportBasics';
import { registerCanvasFaces } from '../../lib/plotter/fonts/load';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { SHOW_AFTER_MS } from '../../lib/waits/registry';
import { inlWaits } from '../../lib/inl/waits';
import { figureLayout, TICK_UNITS } from '../../lib/inl/export/figures';
import { pubDrawn, pubList, pubPython, pubStem, pubZip, zipCount, type DrawnFormat, type PubSource } from '../../lib/inl/export/pubFigure';
import { strToU8, zipSync } from 'fflate';
import ExportSetupFields from '../Plotter/ExportSetupFields';
import { useDialogFocus } from '../Plotter/useDialogFocus';
import { CHART_SIZE, figureOf, onFigures, type FigureSlot } from './figureRegistry';
import { anyNotes } from './plotNotes';
import { NOTES } from './notesPart';
import { IconDownload, IconX } from './InlIcons';
import css from '../../styles/InlExport.module.css';

const MIME: Record<DrawnFormat | 'zip' | 'py', string> = { png: 'image/png', svg: 'image/svg+xml', pdf: 'application/pdf', zip: 'application/zip', py: 'text/x-python' };

type Msg = { kind: 'busy' | 'done' | 'error'; text: string };

/** The plotter's copy icon (PlotterIcons.tsx), drawn here so the first load's InlIcons.tsx does not grow. */
const IconCopy = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={(1.5 * 24) / 14} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x={9} y={9} width={13} height={13} rx={2} />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

const pt = (v: number) => String(Math.round(v * 10) / 10);

export default function FigureExport({ slot, onClose }: { slot: FigureSlot; onClose(): void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);
  useDialogFocus(true, ref, onClose);
  const fig = useSyncExternalStore(onFigures, () => figureOf(slot), () => null);
  const [setup, setSetupState] = useState<ExportSetup>(loadSetup);
  const change = (s: ExportSetup) => {
    setSetupState(s);
    saveSetup(s);
  };
  const lay = figureLayout(setup, fig?.size ?? CHART_SIZE);

  // The preview: the PNG's list at 96 DPI × the device's pixel ratio.
  const cv = useRef<HTMLCanvasElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [pv, setPv] = useState<{ cssW: number; cssH: number } | null>(null);
  const [boxW, setBoxW] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const f = figureOf(slot);
    if (!f) return undefined;
    let live = true;
    const timer = window.setTimeout(() => live && setDrawing(true), SHOW_AFTER_MS);
    void (async () => {
      if (anyNotes()) await NOTES.load();
      const l = await pubList(f, setup);
      await registerCanvasFaces(l.set);
      const c = cv.current;
      const ctx = c?.getContext('2d');
      if (!live || !c || !ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const scale = (96 / 72) * l.lay.ptPerUnit * dpr;
      c.width = Math.max(1, Math.round(l.list.width * scale));
      c.height = Math.max(1, Math.round(l.list.height * scale));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawDisplayList(ctx, l.list);
      c.dataset.scale = String(scale);
      setPv({ cssW: c.width / dpr, cssH: c.height / dpr });
    })()
      .catch((e: unknown) => live && setMsg({ kind: 'error', text: t('inl.fig.failed', { name: t('inl.fig.preview'), why: e instanceof Error ? e.message : String(e) }) }))
      .finally(() => {
        window.clearTimeout(timer);
        if (live) setDrawing(false);
      });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // `fig` changes when the slot's chart does (its name); the setup with every edit.
  }, [fig, setup, slot, t]);

  // A file: its wait on the status line at once and in the dialog after 150 ms; one at a time.
  const busy = useRef(false);
  const [working, setWorking] = useState(false);
  const job = (name: string, work: (f: PubSource, step: (n: number, of: number) => void) => Promise<string>) => {
    const f = figureOf(slot);
    if (busy.current) return;
    if (!f) return setMsg({ kind: 'error', text: t('inl.fig.gone') });
    busy.current = true;
    setWorking(true);
    const w = inlWaits.begin({ kind: 'export', name });
    const t0 = performance.now();
    let text = t('inl.fig.writing', { name });
    const show = () => performance.now() - t0 >= SHOW_AFTER_MS && setMsg({ kind: 'busy', text });
    const timer = window.setTimeout(show, SHOW_AFTER_MS);
    const step = (n: number, of: number) => {
      w.progress(n / of, { n, of, unit: 'items' });
      text = t('inl.fig.files', { name, n, of });
      show();
    };
    void (async () => {
      if (anyNotes()) await NOTES.load();
      return work(f, step);
    })()
      .then((done) => setMsg({ kind: 'done', text: done }))
      .catch((e: unknown) => setMsg({ kind: 'error', text: t('inl.fig.failed', { name, why: e instanceof Error ? e.message : String(e) }) }))
      .finally(() => {
        window.clearTimeout(timer);
        w.end();
        busy.current = false;
        setWorking(false);
      });
  };
  const stem = fig ? pubStem(fig) : 'inl';
  const drawn = (fmt: DrawnFormat) =>
    job(`${stem}.${fmt}`, async (f) => {
      triggerDownload(await pubDrawn(f, setup, fmt), `${stem}.${fmt}`, MIME[fmt]);
      return t('inl.fig.saved', { name: `${stem}.${fmt}` });
    });
  const python = () =>
    job(`${stem}.py`, async (f) => {
      const py = await pubPython(f, setup);
      if (!py) throw new Error(t('inl.fig.noPy'));
      if (py.csv === null || !py.csvName) {
        triggerDownload(py.script, `${py.stem}.py`, MIME.py);
        return t('inl.fig.saved', { name: `${py.stem}.py` });
      }
      // Data over the embedding limit: the script and the file it reads, together.
      const name = `${py.stem}_python.zip`;
      triggerDownload(zipSync({ [`${py.stem}.py`]: strToU8(py.script), [py.csvName]: strToU8(py.csv) }), name, MIME.zip);
      return t('inl.fig.savedCsv', { name, csv: py.csvName });
    });
  const zip = () =>
    job(`${stem}.zip`, async (f, step) => {
      const of = zipCount(f);
      step(0, of);
      triggerDownload(await pubZip(f, setup, (n) => step(n, of)), `${stem}.zip`, MIME.zip);
      return t('inl.fig.saved', { name: `${stem}.zip` });
    });
  const copy = () =>
    job(`${stem}.py`, async (f) => {
      const py = await pubPython(f, setup);
      if (!py) throw new Error(t('inl.fig.noPy'));
      try {
        await navigator.clipboard.writeText(py.script);
      } catch (e) {
        throw new Error(t('inl.fig.copyFailed', { why: e instanceof Error ? e.message : String(e) }));
      }
      return py.csvName ? t('inl.fig.copiedCsv', { csv: py.csvName }) : t('inl.fig.copied');
    });

  const hasPy = !!fig?.py;
  const fit = pv && boxW > 0 && pv.cssW > boxW + 0.5 ? Math.max(1, Math.round((boxW / pv.cssW) * 100)) : 100;
  const buttons: Array<{ id: string; label: string; title: string; run(): void; off?: boolean }> = [
    { id: 'png', label: t('inl.fig.png'), title: t('inl.fig.pngTitle'), run: () => drawn('png') },
    { id: 'svg', label: t('inl.fig.svg'), title: t('inl.fig.svgTitle'), run: () => drawn('svg') },
    { id: 'pdf', label: t('inl.fig.pdf'), title: t('inl.fig.pdfTitle'), run: () => drawn('pdf') },
    { id: 'py', label: t('inl.fig.py'), title: hasPy ? t('inl.fig.pyTitle') : t('inl.fig.noPy'), run: python, off: !hasPy },
    { id: 'zip', label: t('inl.fig.zip'), title: hasPy ? t('inl.fig.zipTitle') : t('inl.fig.noPy'), run: zip },
  ];

  return (
    <div className={css.backdrop} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={css.dialog} role="dialog" aria-modal="true" aria-labelledby="inl-fig-title" tabIndex={-1} data-testid="inl-fig" data-slot={slot}>
        <div className={css.head}>
          <div className={css.headText}>
            <h2 id="inl-fig-title" className={css.title}>{t('inl.fig.title')}</h2>
            <p className={css.sub} data-testid="inl-fig-name">{fig ? fig.title ?? fig.name : t('inl.fig.gone')}</p>
          </div>
          <button type="button" className={css.close} onClick={onClose} aria-label={t('inl.fig.close')} title={t('inl.fig.close')} data-testid="inl-fig-close">
            <IconX size={16} />
          </button>
        </div>
        <div className={css.body}>
          <div className={css.setup}>
            <ExportSetupFields setup={setup} layout={lay} showDpi onChange={change} />
            <p className={css.note} data-testid="inl-fig-size">
              {t('inl.fig.size', { w: pt(lay.widthPt), h: pt(lay.heightPt), text: `${pt(lay.ptPerUnit * TICK_UNITS)} pt`, pw: lay.pngW, ph: lay.pngH, dpi: lay.dpi })}
            </p>
            {isDefaultSetup(setup) && <p className={css.note} data-testid="inl-fig-default">{t('inl.fig.default')}</p>}
            <p className={css.note}>{t('inl.fig.shared')}</p>
          </div>
          <figure className={css.preview}>
            <div ref={box} className={css.previewBox}>
              <canvas
                ref={cv}
                className={css.canvas}
                style={pv ? { width: `${pv.cssW}px` } : { width: 0, height: 0 }}
                role="img"
                aria-label={t('inl.fig.previewAlt', { name: fig?.name ?? '' })}
                data-testid="inl-fig-preview"
                data-w={pv?.cssW}
              />
            </div>
            <figcaption className={css.note} data-testid="inl-fig-caption" data-fit={fit}>
              {drawing ? t('inl.fig.drawing') : fit < 100 ? t('inl.fig.scaled', { pct: fit }) : t('inl.fig.preview')}
            </figcaption>
          </figure>
        </div>
        <div className={css.foot}>
          <div className={css.formats} role="group" aria-label={t('inl.fig.save')} aria-busy={working}>
            {buttons.map((b) => (
              <button key={b.id} type="button" className={css.fmt} onClick={b.run} disabled={b.off || !fig} title={b.title} data-testid={`inl-fig-${b.id}`}>
                <IconDownload size={14} />
                {b.label}
              </button>
            ))}
            <button type="button" className={css.fmt} onClick={copy} disabled={!hasPy} title={hasPy ? t('inl.fig.copyTitle') : t('inl.fig.noPy')} data-testid="inl-fig-copy">
              <IconCopy />
              {t('inl.fig.copy')}
            </button>
          </div>
          <p className={css.status} role="status" aria-live="polite" data-testid="inl-fig-status" data-kind={msg?.kind ?? ''}>
            {msg?.text ?? (hasPy ? '' : t('inl.fig.noPy'))}
          </p>
        </div>
      </div>
    </div>
  );
}
