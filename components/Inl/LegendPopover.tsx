/**
 * V4b-2 (D36), P5b (B-JS): the picker over a legend entry (useChartLegend.tsx' `popover`), in the part `look`: the
 * plotter's ColorSwatchPicker opened at once (closing it, by an outside click, Escape or a swatch chosen, commits) and
 * P5b's "More…" (`inl-legend-more`), which opens the trace in the Inspector's section Trace (D52).
 */
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ColorSwatchPicker from '../Plotter/ColorSwatchPicker';
import { colourTrace, flushColour, openTrace } from './plotLooks';
import type { Pop } from './useChartLegend';
import rs from '../../styles/InlResults.module.css';

export function LegendPopover({ pop, chartKey, kind, onClose }: { pop: Pop; chartKey: string; kind: string; onClose(): void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);
  const [colour, setColour] = useState(pop.colour);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const trigger = ref.current?.querySelector<HTMLButtonElement>('[data-testid=inl-legend-colour]');
    if (!trigger) return undefined;
    trigger.click();
    let opened = false;
    const mo = new MutationObserver(() => {
      const open = trigger.getAttribute('aria-expanded') === 'true';
      if (open) opened = true;
      else if (opened) {
        flushColour();
        close.current();
      }
    });
    mo.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
    const gone = () => {
      flushColour();
      close.current();
    };
    window.addEventListener('scroll', gone, { capture: true, passive: true });
    window.addEventListener('resize', gone);
    return () => {
      mo.disconnect();
      window.removeEventListener('scroll', gone, { capture: true });
      window.removeEventListener('resize', gone);
    };
  }, []);
  const openMore = () => {
    flushColour();
    close.current();
    openTrace(chartKey, kind, pop.id, pop.name);
  };
  const left = Math.max(4, Math.min(pop.x, (typeof window === 'undefined' ? 1000 : window.innerWidth) - 236));
  return (
    <div ref={ref} className={rs.legendPop} style={{ left, top: pop.y }} data-testid="inl-legend-pop" data-trace={pop.id}>
      <ColorSwatchPicker
        value={colour}
        ariaLabel={t('inl.looks.colourOf', { name: pop.name })}
        testId="inl-legend-colour"
        onChange={(hex) => {
          setColour(hex);
          colourTrace(kind, pop.id, hex, pop.name);
        }}
      />
      {/* P5b: on the press, before the picker's outside-press closes the popover under it. */}
      <button
        type="button"
        className={rs.looksBtn}
        onMouseDown={(e) => {
          e.preventDefault();
          openMore();
        }}
        onClick={openMore}
        title={t('inl.looks.propsOf', { name: pop.name })}
        data-testid="inl-legend-more"
      >
        {t('inl.looks.moreLooks')}
      </button>
    </div>
  );
}
