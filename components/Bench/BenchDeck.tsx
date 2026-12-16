import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { requestControl } from '../../lib/bench/view/control';
import { FixedFormat, ReadingFormat, unitOf } from '../../lib/bench/view/format';
import { type BenchSettings, chainOf, DENSITIES, type Density, densityFor, detailsFor, instrumentScope, resolve, setDensity, setDetails, setShown, setView, shownOf, togglePin } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView, LiveView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import styles from '../../styles/BenchDeck.module.css';
import PillTabs, { type PillTabItem } from '../UI/PillTabs';
import FrontPanel, { type DeckMemory } from './FrontPanel';
import { type Item, type ItemCtx, itemsFor, troubleCount } from './items';
import { ClockLine } from './Clocks';
import MeterFiles from './MeterFiles';
import Console from './Console';
import { type LiveBus, LiveWriter } from './live';
import { PlanField } from './LogPlan';
import { instName, NicknameField } from './Nickname';
import Warnings from './Warnings';

interface Props {
  instruments: readonly InstrumentView[];
  busy: readonly BusyView[];
  guard: () => string | null;
  bus: LiveBus;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
  settings: BenchSettings;
  update: (change: (s: BenchSettings) => BenchSettings) => void;
  /** The empty bench's actions; null where the page cannot offer one now. */
  onAdd: (() => void) | null;
  onSim: (() => void) | null;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const ATTENTION = new Set(['paused', 'lost', 'notAnswering', 'frozen']);
const PIN_PATH = 'M10.2 1.6 14.4 5.8 13 6.4 10.6 8.8 10.9 12 9.8 13.1 6.4 9.7 2.6 13.9 2 14 2.1 13.4 6.3 9.6 2.9 6.2 4 5.1 7.2 5.4 9.6 3z';

/** A tab's state: logging (a filled dot), held up (two bars), not logging (a ring), or in need of attention (a
 * triangle). A shape each, not a colour alone. */
function tabState(inst: InstrumentView): 'on' | 'hold' | 'off' | 'bad' {
  if (inst.status === 'lost' || inst.status === 'notAnswering' || inst.status === 'frozen') return 'bad';
  const read = inst.status === 'connected' || inst.status === 'starting';
  if (!inst.logging) return inst.status === 'paused' ? 'hold' : 'off';
  return !read || (inst.supply !== null && !inst.supply.anyLive) ? 'hold' : 'on';
}

/** Everything a card's back says, for the instrument single mode shows: what is pinned first. */
function DeckDetails({ inst, bus, client, settings, update }: { inst: InstrumentView; bus: LiveBus; client: BenchClient; settings: BenchSettings; update: Props['update'] }) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const key = inst.key;
  const chain = useMemo(() => chainOf(inst.model, key), [inst.model, key]);
  const scope = instrumentScope(key);
  const units = resolve(settings, 'units', chain).value;
  const pinIds = resolve(settings, 'pins', chain).value;
  const all = itemsFor(inst);
  const items = useMemo(() => [...all.filter((i) => pinIds.includes(i.id)), ...all.filter((i) => !pinIds.includes(i.id))], [all, pinIds]);
  const ctx = useRef<ItemCtx>({ inst, l: undefined, t, units, read: false });
  const c = ctx.current;
  c.inst = inst;
  c.t = t;
  c.units = units;
  c.read = inst.status === 'connected' || inst.status === 'starting';
  c.l = bus.live.get(key);
  paint.current = () => {
    const w = writer.current as LiveWriter;
    c.l = bus.live.get(key);
    for (let i = 0; i < items.length; i++) if (items[i].live) w.set(`b:${items[i].id}`, items[i].text(c));
  };
  useIsoLayoutEffect(() => {
    (writer.current as LiveWriter).collect(root.current);
    paint.current();
  });
  useEffect(() => bus.listen(() => paint.current()), [bus]);
  const row = (item: Item): React.ReactNode => {
    const name = item.label(c);
    const pinned = pinIds.includes(item.id);
    const word = t(pinned ? 'bench.view.unpin' : 'bench.view.pin', { name });
    return (
      <div key={item.id} data-item={item.id} data-pinned={pinned ? '' : undefined} data-wide={item.id === 'file' || item.id === 'port' ? '' : undefined} title={item.help !== undefined ? t(item.help) : undefined}>
        <dt>
          <button type="button" className={bench.pin} aria-pressed={pinned} aria-label={word} title={word} data-pin={item.id} onClick={() => update((s) => setView(s, scope, 'pins', togglePin(resolve(s, 'pins', chain).value, item.id)))}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d={PIN_PATH} /></svg>
          </button>
          <span>{name}</span>
        </dt>
        {item.live ? <dd data-live={`b:${item.id}`} /> : <dd>{item.text(c)}</dd>}
      </div>
    );
  };
  return (
    <aside className={styles.details} id="bench-deck-details" ref={root} tabIndex={-1} aria-label={t('bench.deck.detailsOf', { name: instName(inst) })} data-testid="bench-deck-details">
      <Warnings inst={inst} client={client} t={t} onAcked={() => { if (root.current !== null) root.current.focus(); }} />
      <dl className={`${bench.items} ${styles.detailItems}`}>{items.map(row)}</dl>
      <PlanField inst={inst} settings={settings} update={update} client={client} />
      <NicknameField inst={inst} client={client} />
      <ClockLine inst={inst} client={client} />
      <Console inst={inst} client={client} />
      <MeterFiles inst={inst} client={client} />
    </aside>
  );
}

/**
 * The bench view (step U4): the instruments as their whole front panels in place of the cards, two or one in a
 * row, or one at a time chosen with tabs (each tab with its instrument's state and reading, so those not shown
 * can still be watched; they keep logging, and cost a line of text an update). The density follows the window's
 * width until the visitor chooses one. The bar has the one legend of the key kinds, and "All outputs off", which
 * does nothing yet: drawn muted, labelled "not yet", with its reason on press or focus (step U5).
 */
export default function BenchDeck({ instruments, busy, guard, bus, client, run, settings, update, onAdd, onSim }: Props) {
  const { t } = useI18n();
  const memory = useRef<DeckMemory | null>(null);
  if (memory.current === null) memory.current = { views: new Map(), stats: new Map() };
  const mem = memory.current;
  const tabs = useRef<HTMLDivElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const [allOff, setAllOff] = useState(false);

  // The window's own density: read after mount, and again only when the width crosses one of its two steps.
  const [fit, setFit] = useState<Density>('one');
  const [roomy, setRoomy] = useState(false);
  useEffect(() => {
    const read = (): void => {
      setFit(densityFor(window.innerWidth));
      setRoomy(detailsFor(window.innerWidth));
    };
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  const density = settings.density !== null ? settings.density : fit;
  const keys = useMemo(() => instruments.map((i) => i.key), [instruments]);
  const shown = shownOf(settings, keys);
  const single = density === 'single';
  const detailsOpen = settings.details !== null ? settings.details : roomy;

  const formats = useMemo(() => {
    const m = new Map<string, ReadingFormat | FixedFormat>();
    for (const inst of instruments) {
      const chainUnits = resolve(settings, 'units', chainOf(inst.model, inst.key)).value;
      if (inst.meter !== null) m.set(inst.key, new ReadingFormat(unitOf(inst.meter.func), inst.meter.func !== 'FREQ' ? inst.meter.range : null, chainUnits));
      else m.set(inst.key, new FixedFormat('V', 3, chainUnits));
    }
    return m;
  }, [instruments, settings]);

  const tabText = (inst: InstrumentView, l: LiveView | undefined): string => {
    const f = formats.get(inst.key);
    if (l === undefined || f === undefined) return '–';
    if (f instanceof ReadingFormat) return l.t === 0 ? '–' : Number.isFinite(l.value) ? `${f.format(l.value)} ${f.unit}` : t('bench.panel.overRange');
    const ch = l.channels;
    const u1 = ch === null ? null : ch[0];
    const u2 = ch === null ? null : ch[2];
    return `${u1 === null ? t('bench.panel.off') : f.format(u1)} · ${u2 === null ? t('bench.panel.off') : f.format(u2)}`;
  };

  paint.current = () => {
    // The statistics of meters whose panel is not drawn count on.
    for (const [key, st] of mem.stats) {
      const l = bus.live.get(key);
      if (l !== undefined) st.add(l.t, l.value);
    }
    if (!single) return;
    const w = writer.current as LiveWriter;
    for (let i = 0; i < instruments.length; i++) {
      const inst = instruments[i];
      const l = bus.live.get(inst.key);
      w.set(`tab:${inst.key}`, tabText(inst, l));
      w.set(`tabn:${inst.key}`, troubleCount(inst) > 0 ? '!' : '');
    }
  };
  useIsoLayoutEffect(() => {
    (writer.current as LiveWriter).collect(tabs.current);
    paint.current();
  });
  useEffect(() => bus.listen(() => paint.current()), [bus]);

  const items: PillTabItem[] = useMemo(() => instruments.map((inst) => {
    const errors = inst.meter !== null ? inst.meter.errors : inst.supply !== null ? inst.supply.errors : [];
    const attention = ATTENTION.has(inst.status) || errors.length > 0;
    return {
      id: inst.key,
      label: '',
      icon: (
        <span className={styles.tab} data-attention={attention ? '' : undefined}>
          <i className={styles.tabMark} data-state={tabState(inst)} />
          <span className={styles.tabName}><b>{inst.model}</b><small title={inst.nickname !== '' ? inst.nickname : undefined}>{inst.nickname !== '' ? inst.nickname : inst.serial.length > 5 ? `…${inst.serial.slice(-4)}` : inst.serial}</small></span>
          <span className={styles.tabValue} data-live={`tab:${inst.key}`} />
          <i className={styles.tabAlert} data-live={`tabn:${inst.key}`} data-fixed={attention ? '' : undefined} />
        </span>
      ),
    };
  }), [instruments]);

  const stateWord = (inst: InstrumentView): string => {
    const base = inst.status === 'connected' ? t(inst.logging ? 'bench.log.on' : 'bench.log.off') : t(`bench.status.${inst.status}`);
    return ATTENTION.has(inst.status) ? `${base}, ${t('bench.deck.tab.attention')}` : base;
  };
  const byKey = useMemo(() => new Map(instruments.map((i) => [i.key, i])), [instruments]);
  const current = byKey.get(shown);
  // W6: a front's way to its details. Two or one per row have no room for them: the bench shows that instrument one
  // at a time with its details open (the density buttons and "Fit the window" go back); one at a time opens them.
  // The focus goes to the details once they are drawn. A stable function, so the fronts (memo) are not drawn again.
  const toFocus = useRef(false);
  const densityNow = useRef(density);
  densityNow.current = density;
  const onDetails = useCallback((key: string): void => {
    toFocus.current = true;
    update((s) => setDetails(setShown(densityNow.current === 'single' ? s : setDensity(s, 'single'), key), true));
  }, [update]);
  useEffect(() => {
    if (!toFocus.current) return;
    const d = document.getElementById('bench-deck-details');
    if (d === null) return;
    toFocus.current = false;
    d.focus({ preventScroll: true });
    d.scrollIntoView({ block: 'nearest' });
  });
  const panel = (inst: InstrumentView): React.ReactNode => (
    <FrontPanel key={inst.key} inst={inst} busy={busy} guard={guard} bus={bus} client={client} run={run} settings={settings} memory={mem} onDetails={onDetails} detailsOpen={single ? detailsOpen : null} />
  );
  const pressAllOff = (): void => {
    // Read-only today: the seam refuses, and the bar says so.
    if (!requestControl('', { kind: 'supply.allOff' }).ok) setAllOff((on) => !on);
  };
  const skip = (): void => {
    const files = document.getElementById('bench-files');
    if (files === null) return;
    files.focus({ preventScroll: true });
    files.scrollIntoView({ block: 'start' });
  };
  const hasSupply = instruments.some((i) => i.supply !== null || i.driver === 'hmc8042');

  return (
    <section className={styles.deck} data-density={density} aria-label={t('bench.deck.view.bench')} data-testid="bench-deck">
      <div className={styles.bar}>
        <span className={styles.seg} role="group" aria-label={t('bench.deck.density.label')}>
          <span className={styles.segLabel} aria-hidden="true">{t('bench.deck.density.label')}</span>
          {DENSITIES.map((d) => (
            <button key={d} type="button" data-act="density" data-density={d} aria-pressed={density === d} onClick={() => update((s) => setDensity(s, d))}>
              <svg viewBox="0 0 18 12" aria-hidden="true">
                {d === 'two' && <path d="M1 1h7v4H1zM10 1h7v4h-7zM1 7h7v4H1zM10 7h7v4h-7z" />}
                {d === 'one' && <path d="M2 1h14v4H2zM2 7h14v4H2z" />}
                {d === 'single' && <path d="M2 4h14v7H2zM2 1h3v1.6H2zM6 1h3v1.6H6zM10 1h3v1.6h-3z" />}
              </svg>
              {t(`bench.deck.density.${d}`)}
            </button>
          ))}
        </span>
        {settings.density !== null && settings.density !== fit && (
          <button type="button" className={bench.btnSmall} data-act="density-auto" title={t('bench.deck.density.autoHelp')} onClick={() => update((s) => setDensity(s, null))}>
            {t('bench.deck.density.auto')}
          </button>
        )}
        <span className={styles.allOffBox} onKeyDown={(e) => { if (e.key === 'Escape') setAllOff(false); }}>
          <button type="button" className={styles.allOff} data-act="all-off" aria-disabled="true" aria-describedby="bench-alloff-why" aria-expanded={allOff} onClick={pressAllOff} onBlur={() => setAllOff(false)}>
            {t('bench.deck.allOff')} <small>{t('bench.deck.notYet')}</small>
          </button>
          <span className={styles.allOffWhy} id="bench-alloff-why" role="status" data-shown={allOff ? '' : undefined} data-testid="bench-alloff-msg">{t('bench.deck.allOffWhy')}</span>
        </span>
      </div>
      {instruments.length > 0 && (
        <p className={styles.legendLine} data-testid="bench-deck-legend">
          <span><i className={styles.swatch} data-chip="view" aria-hidden="true" /><b>{t('bench.deck.kind.view')}</b> {t('bench.deck.legend.view')}</span>
          <span><i className={styles.swatch} data-chip="control" aria-hidden="true" /><b>{t('bench.deck.kind.control')}</b> {t('bench.deck.legend.control')}</span>
          {hasSupply && <span><i className={styles.swatch} data-chip="output" aria-hidden="true" /><b>{t('bench.deck.kind.output')}</b> {t('bench.deck.legend.output')}</span>}
          <span><i className={styles.swatch} data-chip="local" aria-hidden="true" /><b>{t('bench.deck.kind.local')}</b> {t('bench.deck.legend.local')}</span>
          <span><i className={styles.swatch} data-chip="lit" aria-hidden="true" /><b>{t('bench.deck.kind.lit')}</b> {t('bench.deck.legend.lit')}</span>
        </p>
      )}
      {instruments.length > 0 && <button type="button" className={styles.skip} data-act="skip-fronts" onClick={skip}>{t('bench.deck.skip')}</button>}

      {instruments.length === 0 && (
        <div className={styles.empty} data-testid="bench-deck-empty">
          <div className={styles.emptyBench} aria-hidden="true">
            <span><i /><b /></span>
            <span><i /><b /></span>
          </div>
          <h3 className={styles.emptyTitle}>{t('bench.deck.empty.title')}</h3>
          <p className={styles.emptyText}>{t('bench.deck.empty.text')}</p>
          <div className={bench.actions}>
            {onAdd !== null && <button type="button" className={bench.btnPrimary} data-act="deck-add" onClick={onAdd}>{t('bench.connect.add')}</button>}
            {onSim !== null && <button type="button" className={onAdd !== null ? bench.btn : bench.btnPrimary} data-act="deck-sim" onClick={onSim}>{t('bench.connect.sim')}</button>}
          </div>
        </div>
      )}

      {single && instruments.length > 0 && (
        <div className={styles.tabs} ref={tabs}>
          <PillTabs
            items={items}
            value={shown}
            onChange={(id) => update((s) => setShown(s, id))}
            ariaLabel={t('bench.deck.tabs')}
            idPrefix="bench-deck"
            tabProps={(id) => {
              const inst = byKey.get(id);
              return { 'aria-label': inst !== undefined ? t('bench.deck.tab', { model: inst.nickname !== '' ? `${inst.nickname}, ${inst.model}` : inst.model, serial: inst.serial, state: stateWord(inst) }) : id, 'data-tab': id };
            }}
          />
        </div>
      )}

      {single && current !== undefined && (
        <div className={styles.single} data-details={detailsOpen ? '' : undefined} role="tabpanel" id={`bench-deck-panel-${current.key}`} aria-labelledby={`bench-deck-tab-${current.key}`}>
          {panel(current)}
          <div className={styles.detailsBox} data-open={detailsOpen ? '' : undefined}>
            <button type="button" className={styles.detailsToggle} data-act="deck-details" aria-expanded={detailsOpen} aria-controls="bench-deck-details" onClick={() => update((s) => setDetails(s, !detailsOpen))}>
              <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 8 6l-4 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {t('bench.deck.details')}
            </button>
            {detailsOpen && <DeckDetails inst={current} bus={bus} client={client} settings={settings} update={update} />}
          </div>
        </div>
      )}
      {!single && instruments.length > 0 && <div className={styles.grid} data-count={instruments.length}>{instruments.map(panel)}</div>}
    </section>
  );
}
