// U1b: the FFT page's binding to its store (lib/fft/state/store.ts): one store per page in a context, hooks that read
// a slice (a component re-renders only when its slice changes), the undo labels worded, the Undo and Redo buttons and
// the open state of a panel kept in the store's ui.
import { createContext, useCallback, useContext, useEffect, useRef, type PointerEvent as ReactPointerEvent, type SyntheticEvent } from 'react';
import { fmtBandLabel, fmtNumber, fmtParams, fmtSi, windowShortName } from '../../lib/fft/format';
import type { HistoryLabel } from '../../lib/fft/state/history';
import { selectRedoLabel, selectUndoLabel, type FftAction, type FftState, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { hasTranslationKey, useI18n, type TFunc } from '../../lib/ui/i18n';
import styles from '../../styles/Fft.module.css';

export const FftStoreContext = createContext<FftStore | null>(null);

export function useStore(): FftStore {
  const store = useContext(FftStoreContext);
  if (!store) throw new Error('FftStoreContext is not provided');
  return store;
}

/** A slice of the store's state; `selector` must return a stable value (a slice of the state, not a new object). */
export function useFft<T>(selector: (s: FftState) => T): T {
  return useFftStore(useStore(), selector);
}

export function useFftDispatch(): (action: FftAction) => void {
  const store = useStore();
  return store.dispatch;
}

const panelsOf = (s: FftState) => s.ui.panels;

/** A `<details>` kept open or closed in the store's ui (outside undo, restored with the session). */
export function usePanel(id: string, initial = false): { open: boolean; onToggle: (e: SyntheticEvent<HTMLDetailsElement>) => void } {
  const store = useStore();
  const open = useFftStore(store, panelsOf)[id] ?? initial;
  const onToggle = useCallback(
    (e: SyntheticEvent<HTMLDetailsElement>) => {
      const now = e.currentTarget.open;
      const panels = store.getState().ui.panels;
      if ((panels[id] ?? initial) !== now) store.dispatch({ type: 'ui', patch: { panels: { ...panels, [id]: now } } });
    },
    [store, id, initial],
  );
  return { open, onToggle };
}

/** A field's name in a label: its own word when there is one, else the field as it is. */
function fieldText(field: string, t: TFunc): string {
  const key = `fft.undo.f.${field}`;
  return hasTranslationKey(key) ? t(key) : field;
}

/** The setup's fields in hertz. */
const HZ_FIELDS = new Set(['fs', 'cztF1', 'cztF2', 'f0Hint', 'resampleFs']);

/** U6a-1 (P41): a chosen value of these fields in words, by its key ("Plot tab: Harmonics → Window"). */
const VALUE_WORDS: Record<string, Record<string, string>> = {
  tab: { spectrum: 'fft.plot.tabSpectrum', time: 'fft.plot.tabTime', harmonics: 'fft.plot.tabHarmonics', window: 'fft.plot.tabWindow', intnoise: 'fft.plot.tabIntNoise' },
  estimator: { dft: 'fft.setup.estDft', welch: 'fft.setup.estWelch', czt: 'fft.setup.estCzt' },
  resampleMethod: { linear: 'fft.setup.resampleLinear', cubic: 'fft.setup.resampleCubic' },
  welchDetrend: { none: 'fft.undo.v.none', mean: 'fft.undo.v.mean', linear: 'fft.undo.v.linear' },
  windowView: { shape: 'fft.plot.winShape', response: 'fft.plot.winResponse' },
  scale: { tone: 'fft.plot.scaleTone', noise: 'fft.plot.scaleNoise' },
  xScale: { linear: 'fft.undo.v.linear', log: 'fft.undo.v.log' },
  theme: { auto: 'fft.plot.themeAuto', 'mpl-default': 'fft.plot.themeDefault', 'mpl-grid': 'fft.plot.themeGrid', 'mpl-dark': 'fft.plot.themeDark' },
};

/** A value in a label: windows by their catalogue name ("kaiser β 14" → "Kaiser β 14"), on and off worded. */
function valueText(field: string, v: string | number | undefined, t: TFunc): string {
  if (v === undefined) return '—';
  if (v === 'on') return t('fft.undo.on');
  if (v === 'off') return t('fft.undo.off');
  if ((field === 'window' || field === 'windowCompare') && typeof v === 'string') {
    const [kind, ...rest] = v.split(' ');
    if (kind === 'auto') return t('fft.wname.auto');
    // The window's one name (P7); "kaiser β 14" reads "Kaiser β 14".
    return [windowShortName(kind, null, t), ...rest].join(' ');
  }
  const key = typeof v === 'string' ? VALUE_WORDS[field]?.[v] : undefined;
  if (key) return t(key);
  if (field === 'yUnit' && (v === 'nsd' || v === 'asd')) return v.toUpperCase();
  // U4c-1 (P2): a frequency in hertz with its prefix ("fs: 50 MHz → 125 MHz", ux.md §2).
  if (typeof v === 'number' && HZ_FIELDS.has(field)) return fmtSi(v, 'Hz', 7);
  if (field === 'band' && typeof v === 'string') return fmtBandLabel(v);
  return typeof v === 'number' ? fmtNumber(v) : v;
}

/** An undo entry's label in the page's language ("Window: Hann → Kaiser β 14"). */
export function undoText(label: HistoryLabel, t: TFunc): string {
  const p = label.params ?? {};
  const field = String(p.field ?? '');
  if (/^fft\.undo\.(setup|signal|plot)$/.test(label.key)) {
    return t(label.key, { field: fieldText(field, t), from: valueText(field, p.from, t), to: valueText(field, p.to, t) });
  }
  if (/^fft\.undo\.(setup|signal|plot)Many$/.test(label.key)) return t(label.key, { count: fmtNumber(Number(p.count ?? 0)), field: fieldText(field, t) });
  if (label.key === 'fft.undo.what' || label.key === 'fft.undo.whatMore') {
    // U4c-1: an action the tool names, with what it changed ("Snap to integer cycles: N 4096 → 4093").
    const what = String(p.what ?? '');
    const name = hasTranslationKey(what) ? t(what) : t('fft.undo.edit');
    if (p.field === undefined) return name;
    return t(label.key, { what: name, field: fieldText(field, t), from: valueText(field, p.from, t), to: valueText(field, p.to, t), count: fmtNumber(Number(p.count ?? 0)) });
  }
  if (label.key.startsWith('fft.undo.strip')) {
    // U4d-1 (D38): the headline strip's edits, with the figure's, preset's or unit's words (U4d-2b: the reference's name as given).
    return t(label.key, { ...p, fig: t(`fft.strip.fig.${String(p.fig ?? '')}`), preset: t(`fft.strip.preset.${String(p.preset ?? '')}`), unit: t(`fft.strip.unit.${String(p.unit ?? '')}`) });
  }
  return hasTranslationKey(label.key) ? t(label.key, fmtParams(p)) : t('fft.undo.edit');
}

let away = false;
/** U7 (D40): while the Theory tab shows, the analyzer under it is inert and its page keys are off. */
export const setKeysAway = (v: boolean): void => {
  away = v;
};
/** Whether the analyzer's page keys (undo, the plot's keys, cursors, markers, the meter's and sheets' Escape) leave
 *  a key alone: the Theory tab shows (U7), or with `el`, it is typed into a field. */
export const keysOff = (el?: EventTarget | null): boolean => away || (el !== undefined && isTextEntry(el));

/** Whether Ctrl+Z belongs to the focused element (a field the keyboard types into keeps its own text undo). */
export function isTextEntry(el: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  if (el.tagName !== 'INPUT') return false;
  return ['text', 'search', 'number', 'email', 'url', 'tel', 'password', ''].includes((el as HTMLInputElement).type);
}

/** Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y on the page (not while `blocked`, a modal gesture, or typing in a field). */
export function useUndoKeys(store: FftStore, blocked: { current: boolean }): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const undo = k === 'z' && !e.shiftKey;
      const redo = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey);
      if ((!undo && !redo) || keysOff(e.target) || blocked.current) return;
      e.preventDefault();
      store.dispatch({ type: undo ? 'undo' : 'redo' });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [store, blocked]);
}

/** A slider's drag as one gesture: one entry, labelled from its change when released (the shell's capture handler). */
export function useSliderGestures(store: FftStore, blocked: { current: boolean }): (e: ReactPointerEvent) => void {
  const sliding = useRef(false);
  return useCallback((e: ReactPointerEvent) => {
    const el = e.target;
    if (blocked.current || sliding.current || !(el instanceof HTMLInputElement) || el.type !== 'range') return;
    sliding.current = true;
    store.dispatch({ type: 'begin' });
    const end = () => {
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      sliding.current = false;
      store.dispatch({ type: 'commit' });
    };
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
  }, [store, blocked]);
}

/** The Undo and Redo buttons, each with its entry's label in the tooltip (ux.md §3; U1c moves them to the toolbar). U6b-1:
 *  named by their text (axe label-content-name-mismatch in Norwegian); the tooltip, their description, says the step. */
export function UndoRedo() {
  const { t } = useI18n();
  const store = useStore();
  const undo = useFftStore(store, selectUndoLabel);
  const redo = useFftStore(store, selectRedoLabel);
  const undoTitle = undo ? t('fft.undo.button', { label: undoText(undo, t) }) : t('fft.undo.nothing');
  const redoTitle = redo ? t('fft.redo.button', { label: undoText(redo, t) }) : t('fft.redo.nothing');
  return (
    <>
      <button
        type="button"
        className={`${styles.btn} ${styles.btnSmall}`}
        disabled={!undo}
        title={undoTitle}
        aria-keyshortcuts="Control+Z"
        aria-label={t('fft.undo.undo')}
        data-testid="fft-undo"
        onClick={() => store.dispatch({ type: 'undo' })}
      >
        <span aria-hidden="true">↶</span> <span className={styles.undoWord}>{t('fft.undo.undo')}</span>
      </button>
      <button
        type="button"
        className={`${styles.btn} ${styles.btnSmall}`}
        disabled={!redo}
        title={redoTitle}
        aria-keyshortcuts="Control+Shift+Z Control+Y"
        data-testid="fft-redo"
        aria-label={t('fft.undo.redo')}
        onClick={() => store.dispatch({ type: 'redo' })}
      >
        <span aria-hidden="true">↷</span> <span className={styles.undoWord}>{t('fft.undo.redo')}</span>
      </button>
    </>
  );
}
