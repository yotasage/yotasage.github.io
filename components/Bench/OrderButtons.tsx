import React from 'react';
import { useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import Icon from './frame/icons';

/**
 * Step C7e: a front's own way to move it without a pointer (the bench view's fronts have no ⋯ menu): Move earlier and
 * Move later as two small buttons on its line, dimmed at either end (not disabled, so the focus stays; pressed there,
 * the page says it stays). Alt+ArrowUp and Alt+ArrowDown on the focused front
 * do the same (reorder.ts). `onOrder` is the deck's, the same function for every front.
 */
export default function OrderButtons({ id, place, count, onOrder }: { id: string; place: number; count: number; onOrder: (key: string, delta: number) => void }) {
  const { t } = useI18n();
  if (count < 2) return null;
  const keys = t('bench.order.keysY');
  return (
    <span className={bench.order} role="group" aria-label={`${t('bench.order.earlier')}, ${t('bench.order.later')}`}>
      <button type="button" className={bench.flip} data-act="front-earlier" aria-disabled={place <= 0} aria-label={t('bench.order.earlier')} title={`${t('bench.order.earlier')} (${keys})`} onClick={() => onOrder(id, -1)}>
        <Icon name="chevron" size={13} />
      </button>
      <button type="button" className={bench.flip} data-act="front-later" aria-disabled={place >= count - 1} aria-label={t('bench.order.later')} title={`${t('bench.order.later')} (${keys})`} onClick={() => onOrder(id, 1)}>
        <Icon name="chevron" size={13} />
      </button>
    </span>
  );
}
