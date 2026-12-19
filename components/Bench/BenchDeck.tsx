import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { requestControl } from '../../lib/bench/view/control';
import { FixedFormat, meterUnit, ReadingFormat } from '../../lib/bench/view/format';
import { SENSOR_TEXT } from '../../lib/bench/view/sensorView';
import { moveKey } from '../../lib/bench/view/order';
import { type BenchSettings, chainOf, DENSITIES, type Density, densityFor, resolve, setDensity, setOrder, setShown, shownOf, showsBack } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView, LiveView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import card from '../../styles/BenchCard.module.css';
import styles from '../../styles/BenchDeck.module.css';
import frame from '../../styles/BenchFrame.module.css';
import PillTabs, { type PillTabItem } from '../UI/PillTabs';
import Icon, { type IconName } from './frame/icons';
import Popover from './frame/Popover';
import FrontPanel, { type DeckMemory } from './FrontPanel';
import Inspector from './Inspector';
import { troubleCount } from './items';
import { type LiveBus, LiveWriter } from './live';
import { instName } from './Nickname';
import { orderWords, useReorder } from './reorder';
import { useConnectedEver, useFit } from './useFit';
import ZoomControl from './ZoomControl';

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
  /** Where the bench view's own controls go: a place in the Instruments view's bar. */
  slot: HTMLElement | null;
  /** Opens one instrument's inspector (closing the one that was open), or closes it. */
  onInspect: (key: string, open: boolean) => void;
  /** "Skip the instruments": on to the Files view. */
  onSkip: () => void;
  /** C7e: says (aria-live) where a front was moved. */
  say: (text: string) => void;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const ATTENTION = new Set(['paused', 'lost', 'notAnswering', 'frozen']);
const DENSITY_ICON: Readonly<Record<Density, IconName>> = { two: 'row2', one: 'row1', single: 'single' };
/** BL568: the widest front in One (as before), and the narrowest Fit and the zoom make: under 680 px of its own width
 * (706 px with its line's padding and border) a front flows, display over keys, and is twice as tall (measured:
 * 449 px high at 760 px, 871 px at 680 px), so Fit stays above that. In Two per row on a laptop each front has less
 * than that already: it is left as wide as before. */
const FRONT_MOST = 1080;
const FRONT_LO = 720;

/** A tab's state: logging (a filled dot), held up (two bars), not logging (a ring), or in need of attention (a
 * triangle). A shape each, not a colour alone. */
function tabState(inst: InstrumentView): 'on' | 'hold' | 'off' | 'bad' {
  if (inst.status === 'lost' || inst.status === 'notAnswering' || inst.status === 'frozen') return 'bad';
  const read = inst.status === 'connected' || inst.status === 'starting';
  if (!inst.logging) return inst.status === 'paused' ? 'hold' : 'off';
  return !read || (inst.supply !== null && !inst.supply.anyLive) ? 'hold' : 'on';
}

/**
 * The bench view (step U4): the instruments as their whole front panels in place of the cards, two or one in a
 * row, or one at a time chosen with tabs (each tab with its instrument's state and reading, so those not shown
 * can still be watched; they keep logging, and cost a line of text an update). The density follows the window's
 * width until the visitor chooses one. The bar has the one legend of the key kinds, and "All outputs off", which
 * does nothing yet: drawn muted, labelled "not yet", with its reason on press or focus (step U5). Its controls are
 * drawn in the Instruments view's bar (`slot`), and an instrument's details are the inspector the cards use, at the
 * right of the stage: **Details** on a front opens it at any density.
 */
export default function BenchDeck({ instruments, busy, guard, bus, client, run, settings, update, onAdd, onSim, slot, onInspect, onSkip, say }: Props) {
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
  useEffect(() => {
    const read = (): void => {
      setFit(densityFor(window.innerWidth));
    };
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  const density = settings.density !== null ? settings.density : fit;
  const keys = useMemo(() => instruments.map((i) => i.key), [instruments]);
  const shown = shownOf(settings, keys);
  const single = density === 'single';
  const inspected = instruments.find((i) => showsBack(settings, i.key));

  const formats = useMemo(() => {
    const m = new Map<string, ReadingFormat | FixedFormat>();
    for (const inst of instruments) {
      const chainUnits = resolve(settings, 'units', chainOf(inst.model, inst.key)).value;
      if (inst.meter !== null) m.set(inst.key, new ReadingFormat(meterUnit(inst.meter), inst.meter.func !== 'FREQ' ? inst.meter.range : null, chainUnits));
      else m.set(inst.key, new FixedFormat('V', 3, chainUnits));
    }
    return m;
  }, [instruments, settings]);

  const tabText = (inst: InstrumentView, l: LiveView | undefined): string => {
    const f = formats.get(inst.key);
    if (l === undefined || f === undefined) return '–';
    // BL566b: SENSOR? as the meter writes it, never "over range".
    if (f instanceof ReadingFormat) return l.t === 0 ? '–' : l.text === SENSOR_TEXT ? SENSOR_TEXT : Number.isFinite(l.value) ? `${f.format(l.value)} ${f.unit}` : t('bench.panel.overRange');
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
  // W6: a front's way to its details: the inspector at the stage's right, at any density. Pressed again for the
  // instrument it shows, it closes. The focus goes into it once it is drawn. A stable function, so the fronts (memo)
  // are not drawn again.
  const toFocus = useRef(false);
  const inspectedKey = useRef<string | null>(null);
  inspectedKey.current = inspected !== undefined ? inspected.key : null;
  const onDetails = useCallback((key: string): void => {
    const open = inspectedKey.current !== key;
    toFocus.current = open;
    onInspect(key, open);
  }, [onInspect]);
  useEffect(() => {
    if (!toFocus.current) return;
    const d = document.getElementById('bench-deck-details');
    if (d === null) return;
    toFocus.current = false;
    d.focus({ preventScroll: true });
  });
  // C7e: the fronts have their own order (the cards' is another): moved by dragging a front's head, with
  // Alt+ArrowUp/Down on a focused front, or its Move earlier and Move later. In single mode the order is the tabs'.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const words = useMemo(() => orderWords(t), [t]);
  const reorder = useReorder(box, {
    keys,
    axis: 'y',
    onMove: (key, to) => update((s) => setOrder(s, 'frontOrder', moveKey(s.frontOrder, keys, key, to))),
    name: (key) => {
      const i = byKey.get(key);
      return i !== undefined ? instName(i) : key;
    },
    say,
    words,
  });
  // BL568: in One and Two in a row, the fronts no wider than lets the first row be seen whole (Fit), or the tool's
  // zoom of that width; One at a time fits the window's height in the stylesheet.
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const connectedEver = useConnectedEver(instruments);
  useFit({
    scroller,
    grid: single ? null : box,
    count: instruments.length,
    least: 0,
    fixedCols: density === 'two' ? 2 : 1,
    lo: FRONT_LO,
    most: density === 'two' ? Infinity : FRONT_MOST,
    gap: 12,
    zoom: settings.zoom,
    on: !single,
    order: keys.join(),
    key: `${instruments.length}|${density}|${connectedEver}|${JSON.stringify(settings.levels)}`,
  });
  const panel = (inst: InstrumentView, place: number): React.ReactNode => (
    <FrontPanel key={inst.key} inst={inst} busy={busy} guard={guard} bus={bus} client={client} run={run} settings={settings} memory={mem} onDetails={onDetails} detailsOpen={null} place={place} count={instruments.length} onOrder={reorder.step} />
  );
  const pressAllOff = (): void => {
    // Read-only today: the seam refuses, and the bar says so.
    if (!requestControl('', { kind: 'supply.allOff' }).ok) setAllOff((on) => !on);
  };
  const hasSupply = instruments.some((i) => i.supply !== null || i.driver === 'hmc8042');

  const bar = (
    <>
      <span className={frame.seg} role="group" aria-label={t('bench.deck.density.label')}>
        <span className={frame.segLabel} aria-hidden="true">{t('bench.deck.density.label')}</span>
        {DENSITIES.map((d) => (
          <button key={d} type="button" data-act="density" data-density={d} aria-pressed={density === d} title={t(`bench.deck.density.${d}`)} onClick={() => update((s) => setDensity(s, d))}>
            <Icon name={DENSITY_ICON[d]} size={15} />
            <span className={styles.segWord}>{t(`bench.deck.density.${d}`)}</span>
          </button>
        ))}
      </span>
      {!single && instruments.length > 0 && <ZoomControl settings={settings} update={update} t={t} bar />}
      {settings.density !== null && settings.density !== fit && (
        <button type="button" className={bench.btnQuiet} data-act="density-auto" title={t('bench.deck.density.autoHelp')} onClick={() => update((s) => setDensity(s, null))}>
          <Icon name="fit" size={14} />
          {t('bench.deck.density.auto')}
        </button>
      )}
      {instruments.length > 0 && (
        <Popover kind="text" icon="keys" label={t('bench.deck.legend.title')} act="deck-legend" align="end" keep width={420} heading={t('bench.deck.legend.title')}>
          <p className={styles.legendLine} data-testid="bench-deck-legend">
            <span><i className={styles.swatch} data-chip="view" aria-hidden="true" /><b>{t('bench.deck.kind.view')}</b> {t('bench.deck.legend.view')}</span>
            <span><i className={styles.swatch} data-chip="control" aria-hidden="true" /><b>{t('bench.deck.kind.control')}</b> {t('bench.deck.legend.control')}</span>
            {hasSupply && <span><i className={styles.swatch} data-chip="output" aria-hidden="true" /><b>{t('bench.deck.kind.output')}</b> {t('bench.deck.legend.output')}</span>}
            <span><i className={styles.swatch} data-chip="local" aria-hidden="true" /><b>{t('bench.deck.kind.local')}</b> {t('bench.deck.legend.local')}</span>
            <span><i className={styles.swatch} data-chip="lit" aria-hidden="true" /><b>{t('bench.deck.kind.lit')}</b> {t('bench.deck.legend.lit')}</span>
          </p>
        </Popover>
      )}
      <span className={styles.allOffBox} onKeyDown={(e) => { if (e.key === 'Escape') setAllOff(false); }}>
        <button type="button" className={styles.allOff} data-act="all-off" aria-disabled="true" aria-describedby="bench-alloff-why" aria-expanded={allOff} onClick={pressAllOff} onBlur={() => setAllOff(false)}>
          {t('bench.deck.allOff')} <small>{t('bench.deck.notYet')}</small>
        </button>
        <span className={styles.allOffWhy} id="bench-alloff-why" role="status" data-shown={allOff ? '' : undefined} data-testid="bench-alloff-msg">{t('bench.deck.allOffWhy')}</span>
      </span>
    </>
  );

  return (
    <section ref={setScroller} className={`${card.cards} ${styles.deck}`} data-density={density} aria-label={t('bench.deck.view.bench')} data-testid="bench-deck">
      {slot !== null && createPortal(bar, slot)}
      {instruments.length > 0 && <button type="button" className={styles.skip} data-act="skip-fronts" onClick={onSkip}>{t('bench.deck.skip')}</button>}

      {instruments.length === 0 && (
        <div className={card.empty} data-testid="bench-deck-empty">
          <div className={card.emptyBox}>
            <div className={card.emptyArt} aria-hidden="true">
              <span><i /><b /></span>
              <span><i /><b /></span>
            </div>
            <h3 className={card.emptyTitle}>{t('bench.deck.empty.title')}</h3>
            <p className={card.emptyText}>{t('bench.deck.empty.text')}</p>
            <div className={bench.actions}>
              {onAdd !== null && <button type="button" className={bench.btnPrimary} data-act="deck-add" onClick={onAdd}><Icon name="plus" size={14} />{t('bench.connect.add')}</button>}
              {onSim !== null && <button type="button" className={onAdd !== null ? bench.btn : bench.btnPrimary} data-act="deck-sim" onClick={onSim}>{t('bench.connect.sim')}</button>}
            </div>
          </div>
        </div>
      )}

      {single && instruments.length > 0 && (
        <div className={styles.tabs} ref={tabs}>
          <PillTabs
            items={items}
            value={shown}
            onChange={(id) => {
              update((s) => setShown(s, id));
              // An open inspector follows the instrument shown.
              if (inspectedKey.current !== null && inspectedKey.current !== id) onInspect(id, true);
            }}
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
        <div className={styles.single} ref={setBox} role="tabpanel" id={`bench-deck-panel-${current.key}`} aria-labelledby={`bench-deck-tab-${current.key}`}>
          {panel(current, keys.indexOf(current.key))}
        </div>
      )}
      {!single && instruments.length > 0 && <div className={styles.grid} ref={setBox} data-count={instruments.length} data-testid="bench-front-grid">{instruments.map(panel)}</div>}
      {inspected !== undefined && (
        <Inspector key={inspected.key} inst={inspected} bus={bus} client={client} settings={settings} update={update} id="bench-deck-details" open onClose={() => onInspect(inspected.key, false)} deck />
      )}
    </section>
  );
}
