// U1c-2a: the Data & Setup column's building blocks (docs/fft/design.md §3, the plotter's Inspector anatomy of
// docs/plotter/design.md §6): a collapsible section whose collapsed state is a view setting kept in the browser
// (`ys.fft.setup.v1` through lib/fft/setupView.ts, never an undo entry), a label-left row, and the store hooks the
// sections share to change the setup. The plotter's `Section` and `Field` are not used: their test ids and words are
// the Inspector's, and a field here also needs a message line under it (a bad value's limit, E39's cut notes).
import { useCallback, useId, useSyncExternalStore, type ReactNode } from 'react';
import { useI18n } from '../../../lib/ui/i18n';
import type { Setup } from '../../../lib/fft/types';
import { parseSetupView, serializeSetupView, SETUP_VIEW_KEY, toggleSetupSection, type SetupSectionId } from '../../../lib/fft/setupView';
import { useStore } from '../fftStore';
import s from '../../../styles/FftSetup.module.css';

// The collapsed sections, read once from the browser and shared by every section of the page.
let collapsed: SetupSectionId[] | null = null;
const listeners = new Set<() => void>();

function current(): SetupSectionId[] {
  if (collapsed === null) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(SETUP_VIEW_KEY);
    } catch {
      // Storage blocked: every section open.
    }
    collapsed = parseSetupView(raw);
  }
  return collapsed;
}

function toggle(id: SetupSectionId): void {
  collapsed = toggleSetupSection(current(), id);
  try {
    localStorage.setItem(SETUP_VIEW_KEY, serializeSetupView(collapsed));
  } catch {
    // Not kept; the page still shows the change.
  }
  for (const l of listeners) l();
}

/** Opens section `id` if it is collapsed (U4c-1: a pointer such as the f₀ row's coherence line opens its home). */
export function expandSetupSection(id: SetupSectionId): void {
  if (current().includes(id)) toggle(id);
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Whether section `id` is collapsed: open while the page is pre-rendered and hydrated, then as the browser keeps it. */
function useCollapsed(id: SetupSectionId): boolean {
  return useSyncExternalStore(subscribe, () => current().includes(id), () => false);
}

/** One collapsible section (`fft-setup-section-<id>`, its header button `fft-setup-toggle-<id>`). */
export function SetupSection({ id, extra, children }: { id: SetupSectionId; extra?: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  const closed = useCollapsed(id);
  const bodyId = useId();
  return (
    <section className={s.section} data-testid={`fft-setup-section-${id}`} data-collapsed={closed ? '' : undefined}>
      <h2 className={s.head}>
        <button
          type="button"
          className={s.toggle}
          aria-expanded={!closed}
          aria-controls={closed ? undefined : bodyId}
          data-testid={`fft-setup-toggle-${id}`}
          onClick={() => toggle(id)}
        >
          <span className={s.chev} aria-hidden="true">
            ›
          </span>
          {t(`fft.setup.sec.${id}`)}
        </button>
        {extra && <span className={s.headExtra}>{extra}</span>}
      </h2>
      {!closed && (
        <div id={bodyId} className={s.body}>
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * A field: its label on the left, the control on the right (a unit the control does not parse after it). `htmlFor`
 * names the control's id when it is a form element; a control that is not (the shared select) is named by its own
 * aria-label and the label is plain text.
 */
export function Row({ label, htmlFor, unit, children, testId }: { label: ReactNode; htmlFor?: string; unit?: string; children: ReactNode; testId?: string }) {
  return (
    <div className={s.row} data-setup-row="" data-testid={testId}>
      {htmlFor ? (
        <label className={s.label} htmlFor={htmlFor}>
          {label}
        </label>
      ) : (
        <span className={s.label}>{label}</span>
      )}
      <span className={s.ctrl}>
        {children}
        {unit && <span className={s.unit}>{unit}</span>}
      </span>
    </div>
  );
}

/** A setting in words with its checkbox inline (P6): "☑ SNR leaves out H2–H10 (IEEE 1241)…". */
export function CheckRow({ checked, onChange, children, testId }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; testId?: string }) {
  return (
    <label className={s.check} data-setup-row="" data-testid={testId}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className={s.hint}>{children}</p>;
}

/** The setup's changes as store actions: only the fields given (D18: they become the visitor's own), one entry each. */
export function useSetupPatch() {
  const store = useStore();
  const patch = useCallback((partial: Partial<Setup>) => store.dispatch({ type: 'setup', patch: partial }), [store]);
  const patchConv = useCallback(
    (partial: Partial<Setup['conventions']>) =>
      store.dispatch({ type: 'setup', patch: { conventions: { ...store.getState().history.present.setup.conventions, ...partial } } }),
    [store],
  );
  const patchWin = useCallback(
    (partial: Partial<Setup['windowParams']>) =>
      store.dispatch({ type: 'setup', patch: { windowParams: { ...store.getState().history.present.setup.windowParams, ...partial } } }),
    [store],
  );
  return { patch, patchConv, patchWin };
}
