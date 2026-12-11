// The terminal's menu (S5c1, ux.md "Selection … from the menu, with timestamps or as the raw bytes' escapes", D141):
// opened by a right-click on the rows (or Shift+F10 and the menu key with the terminal focused) at the pointer, kept in
// the window; Copy as Ctrl+C copies, the copy the time column does not show, Copy as escapes, Log this value when the
// selection picks one (D142), Capture this value (V3a, D581), Select all. A WAI-ARIA menu as the toolbar's (ToolbarMenu.tsx): the first item takes
// the focus, ↑ ↓ Home End move, Escape and Tab close, a press outside closes; the focus goes back to the terminal.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/PlotterToolbar.module.css';
import { MenuItem, MenuSeparator } from '../Plotter/ToolbarMenu';
import type { CopyMode } from './copySelection';

interface TermMenuProps {
  t: TFunc;
  at: { x: number; y: number } | null;
  hasSelection: boolean;
  timesShown: boolean;
  canPick: boolean;
  onCopy: (mode: CopyMode) => void;
  onSelectAll: () => void;
  onLogValue: () => void;
  /** V3a (D581): "Capture this value" when the selection picks one. */
  onCaptureValue?: () => void;
  /** S5c3, D26: "Values in these lines" over the selection. */
  onValuesIn?: () => void;
  /** `focus`: give the focus back to the terminal (Escape, Tab, an item chosen). */
  onClose: (focus: boolean) => void;
}

const ITEMS = '[role=menuitem]:not([disabled])';

export default function TermMenu({ t, at, hasSelection, timesShown, canPick, onCopy, onSelectAll, onLogValue, onCaptureValue, onValuesIn, onClose }: TermMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) {
      setPos(null);
      return;
    }
    const w = el.offsetWidth, h = el.offsetHeight;
    setPos({ left: Math.max(4, Math.min(at.x, window.innerWidth - w - 4)), top: Math.max(4, Math.min(at.y, window.innerHeight - h - 4)) });
  }, [at]);
  const placed = pos !== null;
  useLayoutEffect(() => {
    if (placed) ref.current?.querySelector<HTMLElement>(ITEMS)?.focus();
  }, [placed]);
  useEffect(() => {
    if (!at) return undefined;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose(false);
    };
    const onResize = () => onClose(false);
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [at, onClose]);
  if (!at) return null;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
      return;
    }
    const items = [...(ref.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    if (items.length === 0) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = (i + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next >= 0) {
      e.preventDefault();
      items[next].focus();
    }
  };
  const run = (fn: () => void) => () => {
    onClose(true);
    fn();
  };
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t('serialSelect.menu')}
      className={s.pop}
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="serial-term-menu"
    >
      <MenuItem onSelect={run(() => onCopy('shown'))} disabled={!hasSelection} keys="Ctrl+C" testId="serial-menu-copy">
        {t('serialSelect.copy')}
      </MenuItem>
      <MenuItem onSelect={run(() => onCopy(timesShown ? 'none' : 'times'))} disabled={!hasSelection} testId="serial-menu-copy-times">
        {t(timesShown ? 'serialSelect.copyNoTimes' : 'serialSelect.copyTimes')}
      </MenuItem>
      <MenuItem onSelect={run(() => onCopy('escapes'))} disabled={!hasSelection} title={t('serialSelect.copyEscapesTitle')} testId="serial-menu-copy-escapes">
        {t('serialSelect.copyEscapes')}
      </MenuItem>
      <MenuSeparator />
      <MenuItem onSelect={run(onLogValue)} disabled={!canPick} title={t('serialSelect.logValueTitle')} testId="serial-menu-log-value">
        {t('serialSelect.logValue')}
      </MenuItem>
      {onCaptureValue && (
        <MenuItem onSelect={run(onCaptureValue)} disabled={!canPick} title={t('serialSelect.captureValueTitle')} testId="serial-menu-capture-value">
          {t('serialSelect.captureValue')}
        </MenuItem>
      )}
      {onValuesIn && (
        <MenuItem onSelect={run(onValuesIn)} disabled={!hasSelection} title={t('serialValues.menuTitle')} testId="serial-menu-values-in">
          {t('serialValues.menu')}
        </MenuItem>
      )}
      <MenuSeparator />
      <MenuItem onSelect={run(onSelectAll)} keys="Ctrl+A" testId="serial-menu-select-all">
        {t('serialSelect.selectAll')}
      </MenuItem>
    </div>
  );
}
