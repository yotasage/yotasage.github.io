import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import s from '../../styles/PlotterSelect.module.css';

/**
 * The plotter's own select (U2b, F27): a button that opens a listbox, themed by the plotter's tokens, in place of the
 * native `<select>`, which the browser draws in its own colours (white lists in the dark Inspector). Keyboard as the
 * WAI-ARIA select-only combobox: Down/Up, Enter, Space or Alt+Down open it at the chosen option; in the list Down/Up,
 * Home/End and PageUp/PageDown move, Enter or Space chooses, Escape and Tab close; typed letters jump to the next
 * option starting with them. Focus stays on the button (`aria-activedescendant`). The list is `position: fixed`, so a
 * scrolling panel never clips it, and it closes when anything around it scrolls or the window resizes.
 */

export type PlOption<T extends string | number> = readonly [T, string];

interface PlSelectProps<T extends string | number> {
  value: T;
  options: readonly PlOption<NoInfer<T>>[];
  onChange: (value: NoInfer<T>) => void;
  testId?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  /** Shown when the value is not among the options (for example a removed trace). */
  placeholder?: string;
}

const TYPE_RESET_MS = 600;

export default function PlSelect<T extends string | number>({
  value,
  options,
  onChange,
  testId,
  ariaLabel,
  disabled,
  className,
  placeholder = '—',
}: PlSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxH: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const id = useId();
  const chosen = options.findIndex(([v]) => String(v) === String(value));

  const openAt = useCallback((i: number) => {
    if (disabled || options.length === 0) return;
    setActive(Math.max(0, Math.min(options.length - 1, i)));
    setOpen(true);
  }, [disabled, options.length]);

  const choose = useCallback((i: number) => {
    const opt = options[i];
    setOpen(false);
    if (opt && String(opt[0]) !== String(value)) onChange(opt[0]);
  }, [options, value, onChange]);

  // Placed under the button (above it when the room below is short), measured against the list's containing block.
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const btn = btnRef.current;
    const list = listRef.current;
    if (!btn || !list) return;
    const r = btn.getBoundingClientRect();
    const origin = list.offsetParent ? (list.offsetParent as HTMLElement).getBoundingClientRect() : null;
    const ox = origin && getComputedStyle(list.offsetParent as Element).position !== 'static' ? origin.left : 0;
    const oy = origin && getComputedStyle(list.offsetParent as Element).position !== 'static' ? origin.top : 0;
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const want = Math.min(280, list.scrollHeight + 2);
    const up = below < want && above > below;
    const maxH = Math.max(80, Math.min(280, up ? above : below));
    const top = up ? r.top - Math.min(want, maxH) - 2 : r.bottom + 2;
    setPos({ left: r.left - ox, top: top - oy, width: r.width, maxH });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btnRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (listRef.current && listRef.current.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('mousedown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  // Keeps the active option in view.
  useEffect(() => {
    if (!open || !pos) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, pos]);

  const typeAhead = (ch: string): number => {
    const now = Date.now();
    const t = now - typed.current.at > TYPE_RESET_MS ? ch : typed.current.text + ch;
    typed.current = { text: t, at: now };
    const q = t.toLowerCase();
    const from = open ? active : Math.max(0, chosen);
    const n = options.length;
    // A repeated single letter cycles; a longer prefix stays on the current option when it still matches.
    const start = q.length === 1 ? from + 1 : from;
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      if (options[i][1].toLowerCase().startsWith(q)) return i;
    }
    return -1;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const n = options.length;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openAt(chosen < 0 ? 0 : chosen);
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        openAt(e.key === 'Home' ? 0 : n - 1);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const i = typeAhead(e.key);
        if (i >= 0) { e.preventDefault(); openAt(i); }
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (e.altKey) choose(active);
        else setActive((i) => Math.min(n - 1, i + 1));
        return;
      case 'ArrowUp':
        e.preventDefault();
        if (e.altKey) choose(active);
        else setActive((i) => Math.max(0, i - 1));
        return;
      case 'Home':
        e.preventDefault();
        setActive(0);
        return;
      case 'End':
        e.preventDefault();
        setActive(n - 1);
        return;
      case 'PageDown':
        e.preventDefault();
        setActive((i) => Math.min(n - 1, i + 10));
        return;
      case 'PageUp':
        e.preventDefault();
        setActive((i) => Math.max(0, i - 10));
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        choose(active);
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        return;
      case 'Tab':
        setOpen(false);
        return;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const i = typeAhead(e.key);
          if (i >= 0) { e.preventDefault(); setActive(i); }
        }
    }
  };

  const label = chosen >= 0 ? options[chosen][1] : placeholder;
  return (
    <div className={`${s.wrap} ${className ?? ''}`}>
      <button
        ref={btnRef}
        type="button"
        role="combobox"
        className={s.trigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={ariaLabel}
        title={chosen >= 0 ? label : undefined}
        data-testid={testId}
        data-value={String(value)}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openAt(chosen < 0 ? 0 : chosen))}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      >
        <span className={s.value}>{label}</span>
        <span className={s.chev} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label={ariaLabel}
          className={s.list}
          data-testid={testId ? `${testId}-list` : undefined}
          style={pos ? { left: pos.left, top: pos.top, minWidth: pos.width, maxHeight: pos.maxH } : { visibility: 'hidden' }}
          // Keeps the focus on the button while the list is clicked.
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map(([v, text], i) => (
            <div
              key={String(v)}
              id={`${id}-${i}`}
              role="option"
              data-index={i}
              data-value={String(v)}
              aria-selected={i === chosen}
              className={`${s.option} ${i === active ? s.active : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={(e) => { e.preventDefault(); choose(i); }}
            >
              {text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
