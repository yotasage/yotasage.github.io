/**
 * E6m: the shell's small parts, moved out of InlTool.tsx (kept under 40 kB): `Splitter`, the drag handle between two
 * panes (useInlLayout.ts' `SplitterProps`), and `SheetHead`, a phone sheet's head (grip, title or tabs, close; a
 * vertical swipe over 8 px is handed to `onSwipe`).
 */
import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import s from '../../styles/InlShell.module.css';
import { IconX } from './InlIcons';
import type { SplitterProps } from './useInlLayout';

export function Splitter({ label, props, hidden }: { label: string; props: SplitterProps; hidden?: boolean }) {
  return <div {...props} className={s.splitter} aria-label={label} title={label} data-hidden={hidden ? '' : undefined} data-testid={`inl-splitter-${props['data-pane']}`} />;
}

export function SheetHead({ title, tabs, onClose, onSwipe }: { title: string; tabs?: ReactNode; onClose(): void; onSwipe(dy: number): void }) {
  const { t } = useI18n();
  const start = useRef<number | null>(null);
  return (
    <div
      className={s.sheetHead}
      onPointerDown={(e: ReactPointerEvent<HTMLDivElement>) => {
        start.current = e.clientY;
      }}
      onPointerUp={(e) => {
        if (start.current !== null && Math.abs(e.clientY - start.current) > 8) onSwipe(e.clientY - start.current);
        start.current = null;
      }}
    >
      <span className={s.sheetGrip} aria-hidden="true" />
      {tabs ?? <h2 className={s.sheetTitle}>{title}</h2>}
      <button type="button" className={s.sheetBtn} onClick={onClose} aria-label={t('inl.shell.close', { what: title })}>
        <IconX />
      </button>
    </div>
  );
}
