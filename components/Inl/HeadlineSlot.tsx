/**
 * H2a (D40, D42, D45, D46; notes-H0.md §5, §6): the headline strip's place in the first load. `useHeadDoc` holds the
 * strip's config (kept as `inl.headline.v1` through memory/prefs.ts; collapse is a view, no undo entry: D43), the
 * toolbar's toggle is `HeadToggle`, and `HeadlineSlot` is the stage's first row: a placeholder of the strip's height
 * (76 px, 73 on a phone, 0 collapsed) until the strip's chunk (HeadlineStrip.tsx, fetched at page start by
 * `prefetchHead`) and the first result are there, so the chart never moves when the strip appears. The rows it hands
 * the strip are exactly the rail's (ResultsRail's `dacRailTiles`, adcTiles.ts' `adcTiles`, K22: once the ADC part is there): the one-home rule.
 * H2b (D43): the tiles are the session's `edit.head` (each change one undo entry, made in the strip's chunk), the views
 * (collapse, meter) headState.ts's flags.
 */
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { HeadDoc } from '../../lib/inl/headline/config';
import { headOf, headTiles, setHeadFlags, useHeadFlags } from './headState';
import { keptHeadline, setKeptHeadline } from '../../lib/inl/memory/prefs';
import type { AdcShown } from './adcView';
import { useAdcPart } from './adcPart';
import type { adcTiles } from './adcTiles';
import { dacRailTiles, sourceName } from './ResultsRail';
import type { HeadInput } from './HeadlineStrip';
import type * as HeadlineStripModule from './HeadlineStrip';
import { part, PartLoading, prefetchPart, usePart } from './lazyPart';
import type { ResultSource } from './resultSources';
import { limitsOf } from './stageEdit';
import type { InlSession } from './useInlSession';
import { IconPanelTop } from './InlIcons';
import h from '../../styles/InlHeadline.module.css';
import tb from '../../styles/PlotterToolbar.module.css';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
export const HEAD = part('head', () => import('./HeadlineStrip') as Promise<typeof HeadlineStripModule>);

/** D46: the strip's chunk fetched at page start, without a wait (not with ?inlSlowParts, whose check needs the wait). */
export const prefetchHead = (): void => prefetchPart(HEAD);

/** The strip's config: read from kept settings once (parts left out named once through `note`) into the session's
 *  edit (its changes are undo entries, made by the strip's chunk: HeadlineStrip.tsx `headEdit`), each change kept
 *  (plain DAC static removes the record). Collapse and the meter view are headState.ts's flags. */
export function useHeadDoc(x: InlSession, note: (text: string) => void): HeadDoc {
  const { t } = useI18n();
  const flags = useHeadFlags();
  // W5a (D59): the view, so a reference naming a removed log is left out (not dropped: Undo of the remove brings it
  // back, and HeadlineStrip's H2c drop never sees it go).
  const head = x.view.head;
  const doc = useMemo(() => headOf(head, flags), [head, flags]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const k = keptHeadline();
    setHeadFlags({ collapsed: !!k.doc.collapsed, meter: !!k.doc.meter });
    x.setBaseHead(headTiles(k.doc));
    if (k.dropped.length) note(t('inl.head.dropped', { parts: k.dropped.join(', ') }));
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready) setKeptHeadline(doc);
  }, [ready, doc]);
  return doc;
}

/** The toolbar's toggle (D45): pressed while the strip shows; one click hides it to 0 px or brings it back. */
export function HeadToggle({ doc }: { doc: HeadDoc }) {
  const { t } = useI18n();
  const shown = !doc.collapsed;
  return (
    <button type="button" className={`${tb.btn} ${shown ? tb.on : ''}`} onClick={() => setHeadFlags({ collapsed: shown })} aria-pressed={shown} aria-label={t('inl.head.toggle')} title={t('inl.head.toggleTip')} data-testid="inl-headline-toggle">
      <IconPanelTop />
    </button>
  );
}

export interface HeadlineSlotProps {
  x: InlSession;
  doc: HeadDoc;
  /** The DAC source shown (null while an ADC log is). */
  source: ResultSource | null;
  /** The ADC log shown on the stage, or null. */
  adc: AdcShown | null;
  pick: number | null;
  phone: boolean;
  /** Opens the Results rail (the overlay, or the phone's sheet) when it is closed. */
  openRail(): void;
  /** H2c: every source, for the comparison's reference (the strip's chunk builds its rows). */
  sources: readonly ResultSource[];
  adcAll: readonly AdcShown[];
  /** H2c: a message in the toolbar (a reference dropped). */
  note(text: string): void;
}

export interface RailOf {
  dac: typeof dacRailTiles;
  adc: typeof adcTiles;
}

export default function HeadlineSlot(p: HeadlineSlotProps) {
  const { x, doc, source, adc, pick, phone } = p;
  const { t } = useI18n();
  const strip = usePart(HEAD, !doc.collapsed);
  const adcMod = useAdcPart(!!adc);
  if (doc.collapsed) return null;
  let input: HeadInput | null = null;
  if (adc?.result && adcMod) input = { kind: 'adc', id: adc.id, name: t('inl.rail.adcName', { name: adc.name }), tiles: adcMod.adcTiles(t, adc), limits: limitsOf(x.edit.stages) };
  else if (!adc && source && x.result) input = { kind: 'dac', id: source.id, name: sourceName(t, source), tiles: dacRailTiles(t, x, source, pick), limits: limitsOf(x.edit.stages) };
  const Strip = strip.mod?.default;
  if (!Strip || !input) {
    return (
      <div className={h.slot} data-testid="inl-headline-slot" data-phone={phone ? '' : undefined}>
        {!Strip && <PartLoading name="head" failed={strip.failed} />}
      </div>
    );
  }
  // The reference's rows are built by the same functions (handed over, so the chunk imports no first-load module).
  return <Strip {...p} input={input} railOf={{ dac: dacRailTiles, adc: adcMod?.adcTiles ?? (() => []) }} />;
}
