/**
 * V1c (D32; notes-V0.md §2): the Results rail. A group per source with today's test ids (`inl-summary-pair`,
 * `inl-summary-log` inside `inl-summary`; `inl-adc-rail` for an ADC log) and rows with `data-k`: the source shown by
 * the toolbar's switch is first and open, every other source is folded to one line ("A · max |INL| 0.41 · max |DNL|
 * 0.22 LSB") whose click shows it. An open group holds its common rows in a datasheet's order (railRows.ts), the
 * selected code's block, "More figures ▸" with the folded rows (open state kept in `inl.view.v1`), and "What stands
 * out" (HintList, moved from the dock's Notes: the first three, then "All (n)"). Each value is a button that opens its
 * chart with its code picked (chartLink.ts), each label a TermLink to its theory topic and each "i" a link to it (K20, BL421: to the figure's own paragraph there).
 * A folded group keeps its rows in the page, hidden, so nothing of a source is lost. The warnings count is
 * `RailWarnings`, in the rail's head. While an analysis runs the DAC groups are dimmed with "Updating…". V1d: each "i"
 * and TermLink opens the theory at its topic (P3: the Theory tab, useTheoryTab.ts). H2a: the headline strip (HeadlineStrip.tsx)
 * points at these rows and flashes one (`data-flash`). H2b: each row of the open group whose figure can be a tile has
 * a pin (`inl-pin-<fig>`, pressed while the figure is on the strip shown for that source kind) that adds or removes it.
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { boolPref, setViewPref, viewPrefs } from '../../lib/inl/memory/prefs';
import { requestChart, type ChartTarget } from './chartLink';
import type { AdcShown } from './adcView';
import { useAdcPart } from './adcPart';
import type { ResultSource } from './resultSources';
import { summaryTiles } from './ResultTiles';
import { adcRows, adcTarget, dacRows, dacTarget, foldText, missingCodes, missingTile, rowValue, type RailRows, type RailTile } from './railRows';
import { limitsOf } from './stageEdit';
import HintList from './HintList';
import TermLink from './TermLink';
import { adcTilePart, adcTileTopic, partHref, tilePart, tileTopic, type TheoryPart, type TheoryTopic } from './theoryTopics';
import type { InlSession } from './useInlSession';
import type { InlPick } from './warnings';
import type { HeadDoc, SourceKind } from '../../lib/inl/headline/config';
import { HEAD } from './HeadlineSlot';
import { SETUP } from './inspectorPart';
import { usePart } from './lazyPart';
import type { Pin as PinPart } from './HeadlineStrip';
import s from '../../styles/InlPanels.module.css';
import rs from '../../styles/InlResults.module.css';

type Go = (g: ChartTarget) => void;

const dataAttrs = (d: Record<string, string> | undefined) => Object.fromEntries(Object.entries(d ?? {}).map(([a, b]) => [`data-${a}`, b]));

/** H2b: what a row's pin needs: the pin itself (from the strip's chunk once it is there), the page, the strip, the kind. */
interface PinOf {
  Pin: typeof PinPart;
  x: InlSession;
  doc: HeadDoc;
  kind: SourceKind;
}

function Row({ q, topic, part, target, go, pin }: { q: RailTile; topic: TheoryTopic | null; part: TheoryPart | null; target: ChartTarget | null; go: Go; pin?: PinOf }) {
  const { t } = useI18n();
  return (
    <div className={rs.row} data-k={q.k} {...dataAttrs(q.data)}>
      <dt className={rs.rowLabel}>
        {topic ? <TermLink topic={topic}>{q.label}</TermLink> : q.label}
        {part && (
          <a className={rs.info} href={partHref(part)} data-testid="inl-rail-info" data-topic={part.topic} data-part={part.part} aria-label={t('inl.rail.infoFig', { name: q.label })} title={t('inl.rail.infoFig', { name: q.label })}>
            {t('inl.rail.info')}
          </a>
        )}
        {pin && <pin.Pin x={pin.x} doc={pin.doc} k={q.k} kind={pin.kind} />}
      </dt>
      <dd className={rs.rowValue} title={q.title}>
        {target ? (
          <button type="button" className={rs.go} data-testid="inl-rail-go" onClick={() => go(target)} title={q.title ? undefined : t('inl.rail.goTitle')}>
            {q.value}
          </button>
        ) : (
          q.value
        )}
      </dd>
      {q.sub && <dd className={rs.rowSub}>{q.sub}</dd>}
    </div>
  );
}

/** "More figures ▸": the folded rows (and what else a group keeps there), its open state shared and kept. */
function More({ open, setOpen, children }: { open: boolean; setOpen(v: boolean): void; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <details className={rs.more} data-testid="inl-rail-more" open={open} onToggle={(e) => { const v = e.currentTarget.open; if (v !== open) setOpen(v); }}>
      <summary>{t('inl.rail.more')}</summary>
      {children}
    </details>
  );
}

/** A folded group's one line; its click shows the source on the stage and opens it here. */
function Fold({ id, colour, text, onSource }: { id: string; colour: string; text: string; onSource(id: string): void }) {
  const { t } = useI18n();
  return (
    <button type="button" className={rs.fold} data-testid="inl-rail-fold" data-source={id} onClick={() => onSource(id)} title={t('inl.rail.foldTitle', { name: text.split(' · ')[0] })}>
      <span className={rs.dot} style={{ background: colour }} aria-hidden="true" />
      <span className={rs.foldText}>{text}</span>
    </button>
  );
}

export const sourceName = (t: TFunc, src: ResultSource) => (src.pn ? t('inl.sum.pairHead', { p: src.pn[0], n: src.pn[1] }) : src.name);

/** The levels stage's missing-code reports of a source (the pair's: both logs'). */
function reportsOf(x: InlSession, src: ResultSource) {
  const of = (id: string) => x.result?.logs.find((a) => a.log === id)?.levels.value?.missing ?? [];
  return src.pnLogs ? src.pnLogs.flatMap(of) : of(src.log);
}

/** A DAC source's rows as the rail draws them (H2a: also the headline's, HeadlineSlot.tsx). */
export function dacRailTiles(t: TFunc, x: InlSession, src: ResultSource, pick: number | null): RailTile[] {
  const tiles: RailTile[] = summaryTiles(t, src, x.edit.stages.interval, pick, limitsOf(x.edit.stages));
  tiles.push(missingTile(t, missingCodes(src.table.steps, reportsOf(x, src))));
  return tiles;
}
const dacTilesOf = (t: TFunc, x: InlSession, src: ResultSource, pick: number | null): RailRows<RailTile> => dacRows(dacRailTiles(t, x, src, pick));

function DacGroup({ x, src, open, pick, onPick, onSource, more, setMore, pins }: {
  x: InlSession; src: ResultSource; open: boolean; pick: number | null; onPick(p: Omit<InlPick, 'seq'>): void; onSource(id: string): void; more: boolean; setMore(v: boolean): void; pins?: Omit<PinOf, 'kind'>;
}) {
  const { t } = useI18n();
  const rows = dacTilesOf(t, x, src, pick);
  const all = [...rows.common, ...rows.folded];
  const go: Go = (g) => {
    if (g.code !== null) onPick({ log: src.log, code: g.code, visitMs: null, run: null });
    requestChart(g);
  };
  const pin = open && pins ? { ...pins, kind: 'dac' as const } : undefined;
  const row = (q: RailTile) => <Row key={q.k} q={q} topic={q.k === 'missing' ? 'lines' : tileTopic(q.k, q.data?.assumed === 'true')} part={tilePart(q.k, q.data?.assumed === 'true')} target={dacTarget(q)} go={go} pin={pin} />;
  const notes = (
    <>
      {src.matched !== undefined && <span className={rs.groupNote}>{t(src.unmet ? 'inl.sum.unmetNote' : src.matched ? 'inl.sum.matched' : 'inl.sum.pooled')}</span>}
      {src.chip && <span className={rs.groupNote} data-testid="inl-summary-chip">{src.chip}</span>}
      {src.driftShown && <span className={rs.groupNote} data-testid="inl-summary-drift">{t('inl.drift.chip')}</span>}
    </>
  );
  return (
    <section className={rs.group} data-testid={src.pnLogs ? 'inl-summary-pair' : 'inl-summary-log'} data-name={src.name} data-source={src.id} data-shown={open ? '' : undefined} aria-current={open ? 'true' : undefined}>
      {open ? (
        <h3 className={rs.groupHead}>
          <span className={rs.dot} style={{ background: src.colour }} aria-hidden="true" />
          {sourceName(t, src)}
          {notes}
        </h3>
      ) : (
        <Fold id={src.id} colour={src.colour} text={foldText(t, sourceName(t, src), rowValue(all, 'inl'), rowValue(all, 'dnl'))} onSource={onSource} />
      )}
      <div className={rs.groupBody} hidden={!open}>
        {!open && <p className={rs.groupNotes}>{notes}</p>}
        <dl className={rs.rows}>{rows.common.map(row)}</dl>
        {rows.pick && <dl className={rs.pick} data-testid="inl-rail-pick">{row(rows.pick)}</dl>}
        <More open={more} setOpen={setMore}>
          <dl className={rs.rows}>{rows.folded.map(row)}</dl>
          <p className={rs.summaryNote}>{t(x.edit.stages.interval === '95' ? 'inl.sum.shows95' : 'inl.sum.showsU')}</p>
        </More>
        <HintList src={src} onPick={onPick} />
      </div>
    </section>
  );
}

function AdcGroup({ a, open, pick, onPick, onSource, more, setMore, pins }: { a: AdcShown; open: boolean; pick: number | null; onPick(p: Omit<InlPick, 'seq'>): void; onSource(id: string): void; more: boolean; setMore(v: boolean): void; pins?: Omit<PinOf, 'kind'> }) {
  const { t } = useI18n();
  const r = a.result;
  // K11b (BL419): the picked code's block when the pick is on this log.
  const adc = useAdcPart(true);
  const tiles = r && adc ? adc.adcTiles(t, a, pick) : [];
  const rows = adcRows(tiles);
  const hist = !!r?.histogram;
  const go: Go = (g) => {
    if (g.code !== null) onPick({ log: a.id, code: g.code, visitMs: null, run: null });
    requestChart(g);
  };
  const pin = open && pins ? { ...pins, kind: 'adc' as const } : undefined;
  const row = (q: RailTile) => <Row key={q.k} q={q} topic={adcTileTopic()} part={adcTilePart(q.k, !!(q.data?.ideal || q.data?.why))} target={adcTarget(q, hist)} go={go} pin={pin} />;
  const notes = adc?.adcNotes(t, a) ?? [];
  if (!tiles.length && !notes.length && open) return null;
  return (
    <section className={rs.adcRail} data-testid="inl-adc-rail" data-log={a.id} data-shown={open ? '' : undefined} aria-current={open ? 'true' : undefined} aria-label={t('inl.adc.title')}>
      {open ? (
        <h3 className={rs.groupHead}>
          <span className={rs.dot} style={{ background: a.colour }} aria-hidden="true" />
          {t('inl.adc.title')} · {a.name}
        </h3>
      ) : (
        <Fold id={a.id} colour={a.colour} text={foldText(t, t('inl.rail.adcName', { name: a.name }), rowValue(tiles, 'max-inl'), rowValue(tiles, 'max-dnl'))} onSource={onSource} />
      )}
      <div className={rs.groupBody} hidden={!open}>
        {rows.common.length > 0 && <dl className={rs.rows} data-testid="inl-adc-tiles">{rows.common.map(row)}</dl>}
        {rows.pick && <dl className={rs.pick} data-testid="inl-rail-pick" data-adc="">{row(rows.pick)}</dl>}
        {(rows.folded.length > 0 || notes.length > 0) && (
          <More open={more} setOpen={setMore}>
            {rows.folded.length > 0 && <dl className={rs.rows} data-testid="inl-adc-tiles" data-folded="">{rows.folded.map(row)}</dl>}
            {notes.length > 0 && (
              <ul className={rs.adcNotes} data-testid="inl-adc-notes">
                {notes.map((n) => <li key={n.key} data-k={n.key}>{n.text}</li>)}
              </ul>
            )}
          </More>
        )}
      </div>
    </section>
  );
}

/** The warnings count in the rail's head; it opens the dock's Notes, where the warnings are listed. */
export function RailWarnings({ n, onOpen }: { n: number; onOpen(): void }) {
  const { t } = useI18n();
  if (!n) return null;
  return (
    <button type="button" className={rs.railWarns} data-testid="inl-rail-warns" data-n={n} onClick={onOpen} title={t('inl.rail.warnsTitle')}>
      {n === 1 ? t('inl.rail.warn1') : t('inl.rail.warns', { n })}
    </button>
  );
}

export interface ResultsRailProps {
  x: InlSession;
  sources: readonly ResultSource[];
  /** The DAC source shown (the toolbar's switch); null while an ADC log is shown. */
  shown: string | null;
  adcAll: readonly AdcShown[];
  /** The ADC log shown on the stage (`adcOn`), or the first ADC log. */
  adcShown: AdcShown | null;
  adcOn: boolean;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  onSource(id: string): void;
  /** H2b: the headline strip's config, for the rows' pins. */
  head?: HeadDoc;
}

export default function ResultsRail({ x, sources, shown, adcAll, adcShown, adcOn, pick, onPick, onSource, head }: ResultsRailProps) {
  const { t } = useI18n();
  const [more, setMoreState] = useState(false);
  useEffect(() => {
    if (boolPref(viewPrefs().more)) setMoreState(true);
  }, []);
  const setMore = (v: boolean) => {
    setMoreState(v);
    setViewPref('more', v);
  };
  const r = x.result;
  const dacShown = adcOn ? null : shown;
  const ordered = dacShown && sources.some((q) => q.id === dacShown) ? [...sources.filter((q) => q.id === dacShown), ...sources.filter((q) => q.id !== dacShown)] : sources;
  // The ADC log shown (or the first) leads the ADC groups, as the stage's ADC chart does.
  const adcOrdered = adcShown ? [adcShown, ...adcAll.filter((a) => a.id !== adcShown.id)] : [...adcAll];
  const adcOpen = adcOn && adcShown ? adcShown : null;
  // H2b: the pins come with the strip's chunk (fetched at page start); none while it is collapsed and not yet loaded.
  const Pin = usePart(HEAD, false).mod?.Pin;
  // K30: the logs a reference cannot serve, said by the Inspector's part.
  const Out = usePart(SETUP, !!r?.leftOut).mod?.LeftOut;
  const pins = Pin && head ? { Pin, x, doc: head } : undefined;
  const common = { onPick, onSource, more, setMore, pins };
  return (
    <div className={rs.rail} data-testid="inl-rail">
      {adcOpen && <AdcGroup a={adcOpen} open pick={pick?.log === adcOpen.id ? pick.code : null} {...common} />}
      {!x.noDac && (
        <div className={rs.summary} data-testid="inl-summary" data-busy={x.busy ? 'true' : 'false'} aria-busy={x.busy}>
          {x.error && <p className={s.failed} role="alert" data-testid="inl-error">{x.error}</p>}
          {r?.leftOut && Out && <Out x={x} />}
          {x.cancelled && <p className={s.muted}>{t('inl.wait.cancelled')}</p>}
          {!r && !x.error && <p className={s.muted}>{t('inl.sum.working')}</p>}
          {x.busy && r && <p className={`${s.muted} ${rs.busyNote}`} data-testid="inl-summary-busy">{t('inl.sum.updating')}</p>}
          <div className={rs.groups} data-stale={x.busy ? 'true' : undefined}>
            {ordered.map((src) => (
              <DacGroup key={src.id} x={x} src={src} open={src.id === dacShown} pick={pick?.code ?? null} {...common} />
            ))}
          </div>
        </div>
      )}
      {adcOrdered.filter((a) => a !== adcOpen).map((a) => <AdcGroup key={a.id} a={a} open={false} pick={pick?.log === a.id ? pick.code : null} {...common} />)}
    </div>
  );
}
