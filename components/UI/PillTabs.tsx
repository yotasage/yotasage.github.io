import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import styles from '../../styles/DesignSystem.module.css';

export interface PillTabItem<T extends string = string> {
  id: T;
  label: string;
  badge?: string | number;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface PillTabsProps<T extends string = string> {
  items: readonly PillTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  variant?: 'segmented' | 'subtle';
  className?: string;
  /**
   * Gives each tab the id `<prefix>-tab-<id>`. A tab names its panel, `<prefix>-panel-<id>`, in `aria-controls` only
   * while an element with that id is in the page: most pages make a panel only while it is shown, and a name of
   * nothing points a screen reader nowhere (BL733). Give the shown panel that id (and `aria-labelledby` the tab's).
   */
  idPrefix?: string;
  /** The id of a tab's panel where it is not `<prefix>-panel-<id>` (a section that a `#link` jumps to keeps its own id). */
  panelIds?: Partial<Record<T, string>>;
  /** Extra attributes and handlers for each tab button (drag and drop, context menu). Its onKeyDown runs first; calling preventDefault there skips the arrow-key handling. */
  tabProps?: (id: T, index: number) => PillTabExtraProps;
}

export type PillTabExtraProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'type' | 'role' | 'disabled'> & {
  [data: `data-${string}`]: string | undefined;
};

export default function PillTabs<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  variant = 'segmented',
  className,
  idPrefix,
  panelIds,
  tabProps,
}: PillTabsProps<T>) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [overflowLeft, setOverflowLeft] = useState(false);
  const [overflowRight, setOverflowRight] = useState(false);

  // The panels that are in the page now, as "\n<id>\n<id>\n": looked up after every render of the tabs (a switch of
  // tab renders them), and kept only when the list changed. A layout effect, so a tab never names a panel that the
  // same switch took away, not even for a frame.
  const [panels, setPanels] = useState('\n');
  useLayoutEffect(() => {
    if (!idPrefix && !panelIds) return;
    let present = '\n';
    for (const item of items) if (document.getElementById(panelIds?.[item.id] ?? `${idPrefix}-panel-${item.id}`)) present += `${item.id}\n`;
    setPanels((was) => (was === present ? was : present));
  });

  const updateOverflow = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const hasLeft = el.scrollLeft > 2;
    const hasRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setOverflowLeft(hasLeft);
    setOverflowRight(hasRight);
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    updateOverflow();
    const onScroll = () => updateOverflow();
    el.addEventListener('scroll', onScroll, { passive: true });
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateOverflow);
      observer.observe(el);
    } else {
      window.addEventListener('resize', updateOverflow);
    }
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (observer) {
        observer.disconnect();
      } else {
        window.removeEventListener('resize', updateOverflow);
      }
    };
  }, [updateOverflow, items.length]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      const enabledIndices = items
        .map((item, idx) => (item.disabled ? -1 : idx))
        .filter((idx) => idx !== -1);
      if (enabledIndices.length <= 1) return;

      const pos = enabledIndices.indexOf(index);
      if (pos === -1) return;

      let nextIndex: number | null = null;
      if (event.key === 'ArrowRight') {
        nextIndex = enabledIndices[(pos + 1) % enabledIndices.length];
      } else if (event.key === 'ArrowLeft') {
        nextIndex = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
      } else if (event.key === 'Home') {
        nextIndex = enabledIndices[0];
      } else if (event.key === 'End') {
        nextIndex = enabledIndices[enabledIndices.length - 1];
      }

      if (nextIndex === null) return;
      event.preventDefault();
      const target = items[nextIndex];
      if (!target) return;
      onChange(target.id);
      buttonRefs.current[nextIndex]?.focus();
    },
    [items, onChange],
  );

  const listClass = [
    styles.pillTabs,
    variant === 'subtle' ? styles.pillTabsSubtle : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={styles.pillTabsWrap}
      data-overflow-left={overflowLeft ? 'true' : undefined}
      data-overflow-right={overflowRight ? 'true' : undefined}
    >
      <div ref={listRef} role="tablist" aria-label={ariaLabel} className={listClass}>
        {items.map((item, index) => {
          const active = item.id === value;
          const tabClass = [
            styles.pillTab,
            size === 'sm' ? styles.pillTabSm : '',
            active ? styles.pillTabActive : '',
            active && variant === 'subtle' ? styles.pillTabSubtleActive : '',
          ]
            .filter(Boolean)
            .join(' ');
          const extra = tabProps?.(item.id, index);

          return (
            <button
              key={item.id}
              {...extra}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              id={idPrefix ? `${idPrefix}-tab-${item.id}` : undefined}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={panels.includes(`\n${item.id}\n`) ? panelIds?.[item.id] ?? `${idPrefix}-panel-${item.id}` : undefined}
              tabIndex={active ? 0 : -1}
              disabled={item.disabled}
              className={extra?.className ? `${tabClass} ${extra.className}` : tabClass}
              onClick={() => {
                if (!item.disabled && item.id !== value) onChange(item.id);
              }}
              onKeyDown={(e) => {
                extra?.onKeyDown?.(e);
                if (!e.defaultPrevented) handleKeyDown(e, index);
              }}
            >
              {item.icon && <span className={styles.pillTabIcon} aria-hidden="true">{item.icon}</span>}
              <span>{item.label}</span>
              {item.badge !== undefined && item.badge !== '' && (
                <span className={styles.pillTabBadge}>{item.badge}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
