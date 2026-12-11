// X1c (P23; the plotter's error card, components/Plotter/LoadPanel.tsx, as prior art): a failed read, shown in the
// stage over the start screen or the plot, whichever way the file came (the start screen's Open, a recent file, a
// drop, a paste, Ctrl+O, the Datasets box): one home, as Data & Setup no longer shows read errors. For each file: the
// message (its file, line and column), the excerpt, the readers' fixes as buttons, "Read as raw samples" with the
// plotter's own form (components/Plotter/RawSamplesForm.tsx) when the readers offer it, and "Choose <file>" for the
// missing half of a header and data pair. Each reads the file again through the page's read, with its wait and Cancel;
// a raw read's settings are kept with the recent file. × or Escape closes the card and gives the focus back to what
// had it when the card came; the work behind it is untouched. Loaded on first use (../lazy.tsx `ReadErrorCard`) with
// the plotter's card styles (styles/PlotterLoad.module.css) and the start screen's words: never a first-load module.
import { useEffect, useRef, useState } from 'react';
import '../../../lib/ui/i18nRegister/fftStart';
import { useI18n, type TFunc } from '../../../lib/ui/i18n';
import type { TranslationKey } from '../../../lib/ui/translations';
import { RawSamplesForm } from '../../Plotter/RawSamplesForm';
import type { ReadProblemView } from '../useFftOpen';
import L from '../../../styles/PlotterLoad.module.css';

export interface ReadErrorCardProps {
  problems: readonly ReadProblemView[];
  onDismiss: () => void;
}

const LIMITS = new Set(['rows', 'channels', 'signals', 'transitions', 'values', 'header', 'zipEntries', 'zipName', 'zipSize', 'zipRatio', 'unpacked', 'npyShape']);

/** The problem's sentence; a cap's reason in the page's language where it has a key (A3's leftover). */
function message(p: ReadProblemView, t: TFunc): string {
  const why = p.params.why;
  const params = p.key === 'limit' && why && LIMITS.has(why) ? { ...p.params, detail: t(`fft.start.limit.${why}` as TranslationKey, p.params) } : p.params;
  return t(`fft.data.err.${p.key}` as TranslationKey, params);
}

/** "Choose <file>…": a file chooser for the half of the pair the reader needs; the two are then read together. */
function Pick({ need, onPick, busy, t }: { need: string; onPick: (f: File) => void; busy: boolean; t: TFunc }) {
  const input = useRef<HTMLInputElement | null>(null);
  const dot = need.lastIndexOf('.');
  return (
    <>
      <button type="button" className={`${L.btn} ${L.primary}`} data-testid="fft-read-pick" disabled={busy} onClick={() => input.current?.click()}>
        {t('fft.start.pick' as TranslationKey, { name: need })}
      </button>
      <input
        ref={input}
        type="file"
        accept={dot > 0 ? need.slice(dot).toLowerCase() : undefined}
        hidden
        data-testid="fft-read-pick-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onPick(file);
        }}
      />
    </>
  );
}

export default function ReadErrorCard({ problems, onDismiss }: ReadErrorCardProps) {
  const { t } = useI18n();
  const head = useRef<HTMLHeadingElement | null>(null);
  const card = useRef<HTMLElement | null>(null);
  // What had the focus when the card came (the Open button, a recent file, the Datasets box), given back on close.
  const opener = useRef<Element | null>(null);
  // A fix, a raw read or a pick is running: its buttons wait until the read ends (a new list, or the card gone).
  const [busy, setBusy] = useState(false);
  useEffect(() => setBusy(false), [problems]);

  useEffect(() => {
    const a = document.activeElement;
    opener.current = a && a !== document.body ? a : null;
    head.current?.focus({ preventScroll: true });
  }, []);

  const close = useRef(() => {});
  close.current = () => {
    const back = opener.current;
    onDismiss();
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
  };
  useEffect(() => {
    // Capture: before the start screen's own Escape (Continue), which leaves an Escape already used alone.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const a = document.activeElement;
      if (a && a !== document.body && a !== opener.current && !card.current?.contains(a)) return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const run = (go: () => unknown) => {
    setBusy(true);
    void Promise.resolve(go()).catch(() => setBusy(false));
  };
  const title = problems.length === 1 ? t('fft.start.errTitle' as TranslationKey, { name: problems[0].file }) : t('fft.start.errTitleN' as TranslationKey, { count: problems.length });

  return (
    <div className={L.dock} data-testid="fft-read-card">
      <section ref={card} className={`${L.card} ${L.error}`} role="alert" aria-labelledby="fft-read-title" aria-busy={busy || undefined}>
        <div className={L.head}>
          <h2 id="fft-read-title" ref={head} tabIndex={-1} className={L.name} style={{ fontSize: 'inherit', margin: 0 }}>
            {title}
          </h2>
          <button type="button" className={L.btn} data-testid="fft-read-close" aria-label={t('fft.start.errClose' as TranslationKey)} title={t('fft.start.errClose' as TranslationKey)} onClick={() => close.current()}>
            ×
          </button>
        </div>
        {problems.map((p, i) => (
          <div
            key={`${p.file}-${i}`}
            data-testid="fft-read-error"
            data-key={p.key}
            data-line={p.line ?? ''}
            data-column={p.column ?? ''}
            style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}
          >
            <div data-testid="fft-read-message">{message(p, t)}</div>
            {p.line !== undefined && p.params.excerpt && (
              <div className={L.excerpt} data-testid="fft-read-excerpt">
                {t('fft.start.found' as TranslationKey)}: <code>{p.params.excerpt}</code>
              </div>
            )}
            {p.raw && p.readRaw && p.source && (
              <RawSamplesForm loader={{ readRaw: (raw) => (run(() => p.readRaw?.(raw)), Promise.resolve()) }} f={{ file: p.source, params: p.params }} t={t} />
            )}
            {p.pairWith && p.params.need && <div className={L.hint}>{t('fft.start.pickHint' as TranslationKey)}</div>}
            {((p.fix && p.fixes.length > 0) || (p.pairWith && p.params.need)) && (
              <div className={L.actions}>
                {p.pairWith && p.params.need && <Pick need={p.params.need} busy={busy} t={t} onPick={(f) => run(() => p.pairWith?.(f))} />}
                {p.fix &&
                  p.fixes.map((id, k) => (
                    <button key={id} type="button" className={`${L.btn} ${k === 0 && !p.pairWith ? L.primary : ''}`} data-fix={id} disabled={busy} onClick={() => run(() => p.fix?.(id))}>
                      {t(`fft.data.fix.${id}` as TranslationKey)}
                    </button>
                  ))}
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
