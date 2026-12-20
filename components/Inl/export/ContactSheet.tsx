/**
 * K19a (BL495): the contact sheet of the Export tab: every figure of the list at once as thumbnails in the stage, in
 * the list's order (those out of the batch dimmed and said so), the selected one marked; a thumbnail pressed (or Enter)
 * selects its figure and goes back to the one-figure preview. Each thumbnail is the figure as its file draws it
 * (thumbs.ts, the preview's way), drawn when it scrolls into view, one at a time with a yield between them, and drawn
 * again only when its figure or the look changes. Past 150 ms the sheet says what it draws ("Drawing the thumbnails:
 * 3 of 12") with a bar, and the status line has the wait (kind `sheet`) with its share.
 *
 * Keys: one Tab stop for the grid (the selected figure's thumbnail first); ← → between thumbnails, ↑ ↓ a row, Home and
 * End to the ends, Enter or Space shows the figure, Escape goes back without choosing. The grid fills the stage's
 * width (a phone: two or one per row).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ExportFigure, ExportLook } from '../../../lib/inl/exportTab/doc';
import { inlWaits } from '../../../lib/inl/waits';
import { SHOW_AFTER_MS } from '../../../lib/waits/registry';
import { useI18n } from '../../../lib/ui/i18n';
import css from '../../../styles/InlExportTab.module.css';
import type { FigureEnv } from './figureInput';
import { SweepRequests } from './inputs/sweep';
import { drawThumb, thumbSig } from './thumbs';

type ThumbState = 'waiting' | 'drawn' | 'gone' | 'empty' | 'failed';

export interface ContactSheetProps {
  figures: readonly ExportFigure[];
  look: ExportLook;
  env: FigureEnv;
  selected: string | null;
  /** A thumbnail chosen: select its figure and show the preview. */
  onPick(id: string): void;
  /** Escape: back to the preview without choosing. */
  onClose(): void;
}

/** The thumbnails in one row (those as high on the page as the first). */
function perRow(buttons: readonly HTMLElement[]): number {
  if (!buttons.length) return 1;
  const top = buttons[0].offsetTop;
  let n = 0;
  for (const b of buttons) if (Math.abs(b.offsetTop - top) < 4) n++;
  return Math.max(1, n);
}

export default function ContactSheet({ figures, look, env, selected, onPick, onClose }: ContactSheetProps) {
  const { t } = useI18n();
  const canvases = useRef(new Map<string, HTMLCanvasElement>());
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const gridRef = useRef<HTMLUListElement | null>(null);
  const sweep = useRef<SweepRequests | null>(null);
  // What each canvas shows (its drawing key) and how it went.
  const shownSig = useRef(new Map<string, string>());
  const [states, setStates] = useState<Readonly<Record<string, ThumbState>>>({});
  const [visible, setVisible] = useState<ReadonlySet<string>>(() => new Set());
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<string | null>(() => selected ?? figures[0]?.id ?? null);
  const envGen = useRef(0);
  const envSeen = useRef<FigureEnv | null>(null);
  if (envSeen.current !== env) {
    envSeen.current = env;
    envGen.current++;
  }
  const sigOf = useCallback((f: ExportFigure) => thumbSig(JSON.stringify([f, look, envGen.current])), [look]);

  // Which thumbnails are in view (or near it): only those are drawn.
  useLayoutEffect(() => {
    const root = gridRef.current?.closest('[data-sheet-room]') ?? null;
    const io = new IntersectionObserver(
      (entries) =>
        setVisible((cur) => {
          const next = new Set(cur);
          for (const e of entries) {
            const id = (e.target as HTMLElement).dataset.id;
            if (!id) continue;
            if (e.isIntersecting) next.add(id);
            else next.delete(id);
          }
          return next.size === cur.size && [...next].every((id) => cur.has(id)) ? cur : next;
        }),
      { root, rootMargin: '200px 0px' },
    );
    for (const b of buttons.current.values()) io.observe(b);
    return () => io.disconnect();
  }, [figures]);

  // The thumbnails in view whose drawing is out of date, drawn one at a time; a newer pass stops this one.
  const gen = useRef(0);
  useEffect(() => {
    const my = ++gen.current;
    const live = () => gen.current === my;
    const todo = figures.filter((f) => visible.has(f.id) && shownSig.current.get(f.id) !== sigOf(f));
    if (!todo.length) {
      setProgress(null);
      setBusy(false);
      return;
    }
    let wait: ReturnType<typeof inlWaits.begin> | null = null;
    const slow = window.setTimeout(() => {
      if (!live()) return;
      setBusy(true);
      wait = inlWaits.begin({ kind: 'sheet', name: t('inl.xt.sheetTitle') });
      wait.progress(0);
    }, SHOW_AFTER_MS);
    setProgress({ done: 0, of: todo.length });
    void (async () => {
      let done = 0;
      for (const f of todo) {
        if (!live()) return;
        const cv = canvases.current.get(f.id);
        const sig = sigOf(f);
        let st: ThumbState = 'failed';
        if (cv) {
          sweep.current ??= new SweepRequests();
          try {
            const r = await drawThumb(cv, f, look, env, sweep.current, live);
            if (r.k === 'cancelled') return;
            st = r.k;
          } catch {
            st = 'failed';
          }
        }
        if (!live()) return;
        shownSig.current.set(f.id, sig);
        setStates((cur) => (cur[f.id] === st ? cur : { ...cur, [f.id]: st }));
        done++;
        setProgress({ done, of: todo.length });
        wait?.progress(done / todo.length);
        // A macrotask between thumbnails keeps the page answering (and the line and the bar painted).
        await new Promise<void>((r) => setTimeout(r, 0));
      }
      if (live()) {
        setProgress(null);
        setBusy(false);
      }
    })().finally(() => {
      window.clearTimeout(slow);
      wait?.end();
      wait = null;
    });
    return () => {
      window.clearTimeout(slow);
      wait?.end();
      wait = null;
    };
  }, [figures, look, env, visible, sigOf, t]);

  useEffect(() => () => sweep.current?.cancel(), []);

  // The figure focused first: the selected one, scrolled into view.
  useEffect(() => {
    const id = selected && figures.some((f) => f.id === selected) ? selected : (figures[0]?.id ?? null);
    setFocus(id);
    const b = id ? buttons.current.get(id) : null;
    b?.focus({ preventScroll: true });
    b?.scrollIntoView({ block: 'nearest' });
    // Only when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKey = (e: React.KeyboardEvent<HTMLUListElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    const ids = figures.map((f) => f.id);
    const i = Math.max(0, ids.indexOf(focus ?? ''));
    const row = perRow(ids.map((id) => buttons.current.get(id)).filter((b): b is HTMLButtonElement => !!b));
    const to =
      e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'ArrowDown' ? i + row : e.key === 'ArrowUp' ? i - row : e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const j = Math.min(ids.length - 1, Math.max(0, to));
    setFocus(ids[j]);
    buttons.current.get(ids[j])?.focus();
  };

  const inBatch = figures.filter((f) => f.inBatch).length;
  return (
    <section className={css.sheet} aria-labelledby="inl-xt-sheet-title" data-testid="inl-xt-sheet-view" data-busy={busy ? 'true' : 'false'} data-left={progress ? progress.of - progress.done : 0}>
      <div className={css.sheetHead}>
        <h3 id="inl-xt-sheet-title" className={css.sheetTitle}>
          {t('inl.xt.sheetTitle')}
        </h3>
        <span className={css.count}>{t('inl.xt.sheetCount', { n: inBatch, of: figures.length })}</span>
        <span className={css.sheetKeys} id="inl-xt-sheet-keys">
          {t('inl.xt.sheetKeys')}
        </span>
      </div>
      {busy && progress && (
        <p className={css.sheetWait} role="status" data-testid="inl-xt-sheet-wait">
          {t('inl.xt.sheetWait', { done: progress.done, of: progress.of })}
          <progress className={css.bar} max={progress.of} value={progress.done} />
        </p>
      )}
      <div className={css.sheetRoom} data-sheet-room="">
        {figures.length === 0 ? (
          <p className={css.empty}>{t('inl.xt.sheetNone')}</p>
        ) : (
          <ul ref={gridRef} className={css.sheetGrid} aria-label={t('inl.xt.sheetTitle')} aria-describedby="inl-xt-sheet-keys" onKeyDown={onKey}>
            {figures.map((f) => {
              const st = states[f.id] ?? 'waiting';
              const note = !f.inBatch ? t('inl.xt.notInBatch') : null;
              const why = st === 'gone' ? t('inl.xt.thumbGone') : st === 'empty' ? t('inl.xt.thumbEmpty') : st === 'failed' ? t('inl.xt.thumbFailed') : st === 'waiting' ? t('inl.xt.thumbWaiting') : null;
              return (
                <li key={f.id} className={css.sheetCell}>
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) buttons.current.set(f.id, el);
                      else buttons.current.delete(f.id);
                    }}
                    className={css.thumb}
                    tabIndex={f.id === focus ? 0 : -1}
                    aria-current={f.id === selected ? 'true' : undefined}
                    aria-label={[f.name, why, note].filter(Boolean).join(', ')}
                    title={t('inl.xt.sheetPick', { name: f.name })}
                    onClick={() => onPick(f.id)}
                    onFocus={() => setFocus(f.id)}
                    data-testid="inl-xt-thumb"
                    data-id={f.id}
                    data-kind={f.kind}
                    data-state={st}
                    data-batch={f.inBatch ? 'true' : 'false'}
                  >
                    <span className={css.thumbPaper} data-bg={look.background}>
                      <canvas
                        ref={(el) => {
                          if (el) canvases.current.set(f.id, el);
                          else canvases.current.delete(f.id);
                        }}
                        className={css.thumbCanvas}
                        hidden={st !== 'drawn'}
                        aria-hidden="true"
                      />
                      {st !== 'drawn' && <span className={css.thumbWhy}>{why}</span>}
                    </span>
                    <span className={css.thumbName}>{f.name}</span>
                    {note && <span className={css.thumbNote}>{note}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
