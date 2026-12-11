// A small anchored panel for the serial monitor's editors that sit beside their control (S5b: colour rules, macros,
// bookmarks): opens under (or over) its anchor, fixed to the window so a scrolling toolbar does not clip it, puts the
// focus on its first field, and closes on Escape, on a press outside and on its own close button, giving the focus back to the anchor.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import css from '../../styles/SerialSend.module.css';

interface PopoverProps {
  open: boolean;
  label: string;
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Opens upward (the send bar's and macro row's editors sit at the bottom of the stage). */
  up?: boolean;
  align?: 'start' | 'end';
  wide?: boolean;
  testId?: string;
  children: ReactNode;
}

export default function Popover({ open, label, anchor, onClose, up, align = 'start', wide, testId, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      if (!a) return;
      const W = window.innerWidth, H = window.innerHeight;
      const p: CSSProperties = {};
      if (up) p.bottom = Math.max(8, H - a.top + 6);
      else p.top = Math.min(H - 48, a.bottom + 6);
      // kept wholly in the window: an end-aligned panel wider than the room left of its anchor moves right
      const w = ref.current?.offsetWidth ?? 0;
      if (align === 'end') p.right = Math.max(8, Math.min(W - a.right, W - 8 - w));
      else p.left = Math.max(8, Math.min(a.left, W - 8 - w));
      p.maxHeight = up ? Math.max(160, a.top - 16) : Math.max(160, H - a.bottom - 16);
      setPos(p);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, anchor, up, align]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const el = ref.current;
    const back = document.activeElement as HTMLElement | null;
    const first = el?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])');
    first?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      const tgt = e.target as Node;
      // a picker's own floating list is outside the panel but belongs to it
      if (el && !el.contains(tgt) && !(back && back.contains(tgt)) && !(tgt as Element).closest?.('[data-popover-keep]')) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    el?.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      el?.removeEventListener('keydown', onKey);
      const now = document.activeElement;
      if (back && document.contains(back) && (!now || now === document.body || el?.contains(now))) back.focus({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      className={`${css.pop} ${wide ? css.popWide : ''}`}
      style={pos}
      role="dialog"
      aria-label={label}
      data-testid={testId}
    >
      {children}
    </div>
  );
}
