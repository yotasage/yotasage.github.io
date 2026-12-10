// The frame of the Inspector's reading sections (S6d2, D323): Inspector › Colour rules and Inspector › Macro, the one
// home design.md's "One home per control" gives them. The plotter's Inspector anatomy as the port's and the logger's:
// a head with a dot, the title and ×, the body; the rail with "Show the Inspector" while the panel is hidden. On mount
// the focus moves to the section's first field (the toolbar's Colours, the macro row's `+` or a right-click opened it)
// and goes back to the opener when the section closes. Escape closes it from anywhere on the page, as the logger
// editor's (D289), once nothing else took the key and no dialog, menu or phone sheet is open.
import { useEffect, useRef, type ReactNode } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import ins from '../../styles/PlotterInspector.module.css';
import s from '../../styles/Serial.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { IconPanel } from './icons';

const FIELDS = 'input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])';

interface FrameProps {
  t: TFunc;
  open: boolean;
  onOpen: (open: boolean) => void;
  onClose: () => void;
  title: string;
  kind?: string;
  closeLabel: string;
  dot?: string;
  testId: string;
  children: ReactNode;
}

export default function InspectorFrame({ t, open, onOpen, onClose, title, kind, closeLabel, dot, testId, children }: FrameProps) {
  const ref = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || ev.isComposing) return;
      for (const el of document.querySelectorAll('[data-sheet], dialog[open], [role=dialog], [role=alertdialog], [role=menu], [aria-modal=true]')) {
        if (el.getClientRects().length > 0) return;
      }
      ev.preventDefault();
      close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // the focus into the section on its first open, and back to the opener when it closes. U1b (D384): shown by its tab
  // (the focus on a tab of the right sidebar) or in a closed part's place (the focus on nothing), the section leaves
  // the focus where it is: the tab keeps it, and RightTabs.tsx moves a lost focus to the tab shown.
  useEffect(() => {
    if (!open) return undefined;
    const at = document.activeElement;
    const back = at instanceof HTMLElement && at !== document.body && !ref.current?.contains(at) ? at : null;
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? ref.current?.querySelector<HTMLElement>(FIELDS);
    if (back && back.getAttribute('role') !== 'tab') first?.focus({ preventScroll: true });
    const aside = ref.current;
    return () => {
      const at = document.activeElement;
      if (back?.isConnected && (!at || at === document.body || !at.isConnected || aside?.contains(at))) back.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) {
    return (
      <div className={`${s.rail} ${pp.railRight}`}>
        <button type="button" className={s.railBtn} onClick={() => onOpen(true)} aria-label={t('serial.port.showInspector')} title={t('serial.port.showInspector')} aria-controls="serial-right-pane" aria-expanded={false} data-testid="serial-insp-show">
          <IconPanel />
        </button>
      </div>
    );
  }
  return (
    <aside ref={ref} className={ins.inspector} data-testid={testId} aria-label={title}>
      <div className={ins.head}>
        <span className={lg.dot} style={dot ? { background: dot } : undefined} aria-hidden="true" />
        <span className={ins.title}>
          {title}
          {kind && <span className={ins.titleKind}> · {kind}</span>}
        </span>
        <button type="button" className={s.railBtn} onClick={onClose} aria-label={closeLabel} title={closeLabel} data-testid={`${testId}-close`}>
          ×
        </button>
      </div>
      <div className={ins.body}>{children}</div>
    </aside>
  );
}
