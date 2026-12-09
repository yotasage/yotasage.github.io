/**
 * H2a (D40, D42, D45, D46; notes-H0.md §5, §6): the headline strip's place in the first load. `useHeadDoc` holds the
 * strip's config (kept as `inl.headline.v1` through memory/prefs.ts; collapse is a view, no undo entry: D43), the
 * toolbar's toggle is `HeadToggle`, and `HeadlineSlot` is the stage's first row: a placeholder of the strip's height
 * (76 px, 73 on a phone, 0 collapsed) until the strip's chunk (HeadlineStrip.tsx, fetched at page start by
 * `prefetchHead`) and the first result are there, so the chart never moves when the strip appears. The rows it hands
 * the strip are exactly the rail's (ResultsRail's `dacRailTiles`, adcView's `adcTiles`): the one-home rule.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { DEFAULT_HEAD, editHead, type HeadDoc, type HeadEdit } from '../../lib/inl/headline/config';
import { keptHeadline, setKeptHeadline } from '../../lib/inl/memory/prefs';
import { adcTiles, type AdcShown } from './adcView';
import { dacRailTiles, sourceName } from './ResultsRail';
import type { HeadInput } from './HeadlineStrip';
import type HeadlineStripComponent from './HeadlineStrip';
import { part, PartLoading, prefetchPart, usePart } from './lazyPart';
import type { ResultSource } from './resultSources';
import { limitsOf } from './stageEdit';
import type { InlSession } from './useInlSession';
import { IconPanelTop } from './InlIcons';
import h from '../../styles/InlHeadline.module.css';
import tb from '../../styles/PlotterToolbar.module.css';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
const HEAD = part('head', () => import('./HeadlineStrip') as Promise<{ default: typeof HeadlineStripComponent }>);

/** D46: the strip's chunk fetched at page start, without a wait (not with ?inlSlowParts, whose check needs the wait). */
export const prefetchHead = (): void => prefetchPart(HEAD);

/** The strip's config: read from kept settings once, each change kept (plain DAC static removes the record). */
export function useHeadDoc(): { doc: HeadDoc; edit(e: HeadEdit): void } {
  const [doc, setDoc] = useState<HeadDoc>(DEFAULT_HEAD);
  const ref = useRef(doc);
  useEffect(() => {
    ref.current = keptHeadline().doc;
    setDoc(ref.current);
  }, []);
  const edit = useCallback((e: HeadEdit) => {
    const next = editHead(ref.current, e);
    if (next === ref.current) return;
    ref.current = next;
    setKeptHeadline(next);
    setDoc(next);
  }, []);
  return { doc, edit };
}

/** The toolbar's toggle (D45): pressed while the strip shows; one click hides it to 0 px or brings it back. */
export function HeadToggle({ doc, edit }: { doc: HeadDoc; edit(e: HeadEdit): void }) {
  const { t } = useI18n();
  const shown = !doc.collapsed;
  return (
    <button type="button" className={`${tb.btn} ${shown ? tb.on : ''}`} onClick={() => edit({ kind: 'collapse', on: shown })} aria-pressed={shown} aria-label={t('inl.head.toggle')} title={t('inl.head.toggleTip')} data-testid="inl-headline-toggle">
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
}

export default function HeadlineSlot({ x, doc, source, adc, pick, phone, openRail }: HeadlineSlotProps) {
  const { t } = useI18n();
  const strip = usePart(HEAD, !doc.collapsed);
  if (doc.collapsed) return null;
  let input: HeadInput | null = null;
  if (adc?.result) input = { kind: 'adc', id: adc.id, name: t('inl.rail.adcName', { name: adc.name }), tiles: adcTiles(t, adc), limits: limitsOf(x.edit.stages) };
  else if (!adc && source && x.result) input = { kind: 'dac', id: source.id, name: sourceName(t, source), tiles: dacRailTiles(t, x, source, pick), limits: limitsOf(x.edit.stages) };
  const Strip = strip.mod?.default;
  if (!Strip || !input) {
    return (
      <div className={h.slot} data-testid="inl-headline-slot" data-phone={phone ? '' : undefined}>
        {!Strip && <PartLoading name="head" failed={strip.failed} />}
      </div>
    );
  }
  return <Strip doc={doc} input={input} phone={phone} openRail={openRail} />;
}
