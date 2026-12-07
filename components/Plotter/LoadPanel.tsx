/**
 * The load panel over the plot (P4b, design.md §10 Loading and Error, ux.md §5): while a file is read, its name,
 * bytes, rows, a progress bar, the early overview the data core sends (`loadPreview`) and Cancel; when a file is
 * refused, where (line and column), what was found and one button per fix (D29), or the 32-bit offer at the byte
 * cap; an RTB2000 header or data file opened alone, a button to pick the file it needs (N1r-b); a file refused by its
 * content (N1b-1: recognised but not read yet, unknown, ambiguous), the words for it and "Read as raw samples"
 * (RawSamplesForm.tsx); after a read that skipped lines, how many. State comes from `FileLoader` (fileLoad.ts).
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import styles from '../../styles/PlotterLoad.module.css';
import type { FileLoader, LoadFailure, LoadPreview, LoaderState, RereadOffer } from './fileLoad';
import { RawSamplesForm } from './RawSamplesForm';
import { bytesText, timeLeftText } from './waitWords';
import { useWaitClock } from './JobBusy';

export { bytesText };

function drawPreview(canvas: HTMLCanvasElement, p: LoadPreview, colors: string[]): void {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  const lanes = p.lanes.length / (2 * p.width);
  const colW = w / p.width;
  const pad = 3 * dpr;
  for (let c = 0; c < lanes; c++) {
    let lo = Infinity;
    let hi = -Infinity;
    const base = c * p.width * 2;
    for (let i = 0; i < p.width * 2; i++) {
      const v = p.lanes[base + i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (!(hi >= lo)) continue;
    const span = hi > lo ? hi - lo : 1;
    const y = (v: number) => h - pad - ((v - lo) / span) * (h - 2 * pad);
    ctx.fillStyle = colors[c % colors.length];
    ctx.globalAlpha = 0.8;
    for (let i = 0; i < p.width; i++) {
      const mn = p.lanes[base + 2 * i];
      const mx = p.lanes[base + 2 * i + 1];
      if (!(mx >= mn)) continue;
      const y0 = y(mx);
      ctx.fillRect(i * colW, y0, Math.max(1, colW + 0.5), Math.max(dpr, y(mn) - y0));
    }
  }
  ctx.globalAlpha = 1;
}

function Progress({ loader, s, colors, t }: { loader: FileLoader; s: NonNullable<LoaderState['loading']>; colors: string[]; t: TFunc }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current && s.preview) drawPreview(ref.current, s.preview, colors);
  }, [s.preview, colors]);
  // O3b: laid out at once but shown after the wait's first 150 ms (a short read shows nothing), with the time left.
  const { shown, now } = useWaitClock(s.progress.startedAt);
  const left = timeLeftText(t, s.progress, now);
  return (
    <section className={styles.card} data-testid="plotter-load-progress" data-shown={shown ? 'true' : 'false'} data-left={left ?? ''} aria-label={t('plotter.load.reading', { name: s.name })}>
      <div className={styles.head}>
        <span className={styles.name} title={s.name}>
          {t('plotter.load.reading', { name: s.name })}
          {s.count > 1 ? ` · ${t('plotter.load.queue', { index: s.index, count: s.count })}` : ''}
        </span>
      </div>
      <progress className={styles.bar} max={Math.max(1, s.total)} value={Math.min(s.bytes, s.total)} aria-label={t('plotter.load.bytes', { read: bytesText(s.bytes), total: bytesText(s.total) })} />
      {s.preview && <canvas ref={ref} className={styles.preview} data-testid="plotter-load-preview" data-rows={s.preview.rows} aria-label={t('plotter.load.preview')} role="img" />}
      <div className={styles.row}>
        <span className={styles.meta} data-testid="plotter-load-bytes" aria-live="polite">
          {t('plotter.load.bytes', { read: bytesText(s.bytes), total: bytesText(s.total) })} · {t('plotter.load.rows', { rows: s.rows.toLocaleString() })}
          {left && <span data-testid="plotter-load-left"> · {left}</span>}
        </span>
        <button type="button" className={styles.btn} data-testid="plotter-load-cancel" onClick={() => loader.cancel()}>
          {t('plotter.load.cancel')}
        </button>
      </div>
    </section>
  );
}

function problemText(f: LoadFailure, t: TFunc): string {
  const p = f.params;
  if (p.problem === 'columns') return t('plotter.load.problem.columns', { found: p.found, expected: p.expected });
  return t(f.fixes.includes('decimal-comma') ? 'plotter.load.problem.decimalComma' : 'plotter.load.problem.number', { excerpt: p.excerpt });
}

/**
 * The extensions a refused RTB file's partner may have: the needed name's, and for a header whose name gave no hint
 * (neither `.bxm` nor `.fxm`) either data extension, as `rtbDataNames` pairs it.
 */
function neededExts(f: LoadFailure): string[] {
  const ext = (n: string) => n.slice(n.lastIndexOf('.') + 1).toLowerCase();
  const need = ext(f.need ?? '');
  if (f.params.problem === 'missing-data' && !/^(bxm|fxm)$/.test(ext(f.name))) return ['bin', 'flt'];
  return [need];
}

/**
 * O1c: a drop zone in the card for the file a lone RTB header or data file needs. A dropped file with a needed
 * extension is read as the pair (any other dropped files are left out); anything else is refused with the name of the
 * file it needs. The drop stays in the card (the stage's own drop would read the files on their own).
 */
function DropNeeded({ loader, f, t }: { loader: FileLoader; f: LoadFailure; t: TFunc }) {
  const [over, setOver] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const need = f.need as string;
  const exts = neededExts(f);
  return (
    <div
      className={`${styles.drop} ${over ? styles.dropOver : ''}`}
      data-testid="plotter-load-drop"
      onDragEnter={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const files = [...(e.dataTransfer.files ?? [])];
        const file = files.find((x) => exts.includes(x.name.slice(x.name.lastIndexOf('.') + 1).toLowerCase()));
        if (file) {
          setWrong(null);
          void loader.pickNeeded(file);
        } else if (files.length > 0) setWrong(t('plotter.rsRtb.dropWrong', { got: files.map((x) => x.name).join(', '), name: need, ext: exts.map((x) => `.${x.toUpperCase()}`).join(' / ') }));
      }}
    >
      <span>{t('plotter.rsRtb.drop', { name: need })}</span>
      {wrong && (
        <span className={styles.dropWrong} role="alert" data-testid="plotter-load-drop-wrong">
          {wrong}
        </span>
      )}
    </div>
  );
}

/** Picks the RTB header or data file a refused file needs; the pair is then read (N1r-b). */
function PickNeeded({ loader, need, t }: { loader: FileLoader; need: string; t: TFunc }) {
  const input = useRef<HTMLInputElement | null>(null);
  const dot = need.lastIndexOf('.');
  return (
    <>
      <button type="button" className={`${styles.btn} ${styles.primary}`} data-testid="plotter-load-pick" onClick={() => input.current?.click()}>
        {t('plotter.rsRtb.pick', { name: need })}
      </button>
      <input
        ref={input}
        type="file"
        accept={dot > 0 ? need.slice(dot).toLowerCase() : undefined}
        style={{ display: 'none' }}
        data-testid="plotter-load-pick-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void loader.pickNeeded(file);
        }}
      />
    </>
  );
}

function Failure({ loader, f, t }: { loader: FileLoader; f: LoadFailure; t: TFunc }) {
  const imp = f.kind === 'import';
  return (
    <section className={`${styles.card} ${styles.error}`} data-testid="plotter-load-error" role="alert">
      <div className={styles.name}>{t('plotter.load.errorTitle', { name: f.name })}</div>
      {imp ? (
        <>
          <div>
            <span className={styles.where} data-testid="plotter-load-where">{t('plotter.load.where', { line: f.params.line, column: f.params.column })}</span>: {problemText(f, t)}
          </div>
          {f.params.excerpt && (
            <div className={styles.excerpt} data-testid="plotter-load-excerpt">
              {t('plotter.load.found')}: {f.params.excerpt}
            </div>
          )}
        </>
      ) : (
        <div data-testid="plotter-load-message" data-problem={f.kind === 'format' ? f.params.problem : undefined}>
          {f.kind === 'format' ? t(`plotter.formats.${f.params.problem}`, f.params) : f.message}
        </div>
      )}
      {f.fixes.includes('raw-samples') && <RawSamplesForm loader={loader} f={f} t={t} />}
      {f.f32 && <div className={styles.hint}>{t('plotter.load.f32Hint')}</div>}
      {f.need && <DropNeeded loader={loader} f={f} t={t} />}
      <div className={styles.actions}>
        {f.need && <PickNeeded loader={loader} need={f.need} t={t} />}
        {f.fixes.filter((fix) => fix !== 'raw-samples').map((fix, i) => (
          <button key={fix} type="button" className={`${styles.btn} ${i === 0 ? styles.primary : ''}`} data-fix={fix} onClick={() => void loader.fix(fix)}>
            {t(`plotter.load.fix.${fix}`)}
          </button>
        ))}
        {f.f32 && (
          <button type="button" className={`${styles.btn} ${styles.primary}`} data-testid="plotter-load-f32" onClick={() => void loader.readF32()}>
            {t('plotter.load.tryF32')}
          </button>
        )}
        <button type="button" className={styles.btn} data-testid="plotter-load-dismiss" onClick={() => loader.dismiss()}>
          {t('plotter.load.dismiss')}
        </button>
      </div>
    </section>
  );
}

/** The panel over the plot; renders nothing when no file is being read and nothing is to be said. */
export default function LoadPanel({ loader, colors }: { loader: FileLoader; colors: string[] }) {
  const { t } = useI18n();
  const s = useSyncExternalStore(loader.subscribe, loader.get, loader.get);
  const dock = useRef<HTMLDivElement | null>(null);
  const shown = s.loading ? 'loading' : s.failure ? 'failure' : s.note ? 'note' : null;
  // At phone and tablet widths the plot is below the Data panel: bring a new card into view (no scroll when it is).
  useEffect(() => {
    if (shown) dock.current?.firstElementChild?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  if (!shown) return null;
  return (
    <div className={styles.dock} ref={dock}>
      {s.loading && <Progress loader={loader} s={s.loading} colors={colors} t={t} />}
      {!s.loading && s.failure && <Failure loader={loader} f={s.failure} t={t} />}
      {!s.loading && !s.failure && s.note && (
        <section className={`${styles.card} ${styles.note}`} data-testid="plotter-load-note" role="status">
          <div>{s.note}</div>
          <div className={styles.actions}>
            <button type="button" className={styles.btn} onClick={() => loader.dismiss()}>
              {t('plotter.load.dismiss')}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

/** The precision select's offer to read open files again (in the Data panel). */
export function RereadOfferNote({ loader }: { loader: FileLoader }) {
  const { t } = useI18n();
  const s = useSyncExternalStore(loader.subscribe, loader.get, loader.get);
  const o: RereadOffer | null = s.offer;
  if (!o) return null;
  const n = o.ids.length;
  return (
    <div className={styles.offer} data-testid="plotter-reread-offer">
      {n > 0 && <div>{t(n === 1 ? 'plotter.load.rereadOfferOne' : 'plotter.load.rereadOffer', { count: n })}</div>}
      {o.missing > 0 && <div data-testid="plotter-reread-missing">{t('plotter.load.rereadMissing', { count: o.missing })}</div>}
      <div className={styles.actions}>
        {n > 0 && (
          <button type="button" className={`${styles.btn} ${styles.primary}`} data-testid="plotter-reread" onClick={() => void loader.reread()}>
            {t('plotter.load.reread')}
          </button>
        )}
        <button type="button" className={styles.btn} data-testid="plotter-reread-keep" onClick={() => loader.keep()}>
          {n > 0 ? t('plotter.load.rereadKeep') : t('plotter.load.dismiss')}
        </button>
      </div>
    </div>
  );
}
