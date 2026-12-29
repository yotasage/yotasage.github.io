// Instrument control: everything a card can say about its instrument beyond the reading, as one table (step U2).
// The back of a card shows every item of its kind; the front shows the pinned ones; a later card face can take
// what it needs by id. An item that is `live` is written at the live rate (only where it is visible); the others
// change with a snapshot only and are rendered by React.

import type { InstrumentView, LiveView } from '../../lib/bench/worker/protocol';
import { fmtQuantity, meterUnit, type Units } from '../../lib/bench/view/format';
import type { TFunc } from '../../lib/ui/i18n';
import { fmtBytes, fmtCount, fmtDuration } from './live';

/** What an item is said from. One object per card, filled in before the items are asked. */
export interface ItemCtx {
  inst: InstrumentView;
  /** Undefined until the instrument has a link or a log. */
  l: LiveView | undefined;
  /** Now on the scale of `l.t` (the bus's clock). */
  clock: { now(): number };
  t: TFunc;
  units: Units;
  /** The instrument is read now (connected or starting). */
  read: boolean;
}

export interface Item {
  id: string;
  on: 'any' | 'meter' | 'supply';
  live: boolean;
  label: (c: ItemCtx) => string;
  /** Translation key of a sentence that explains the item (a tooltip). */
  help?: string;
  text: (c: ItemCtx) => string;
}

const NONE = '–';
/** A reading older than this is shown as not updating (a supply is asked once or twice a second). */
export const STALE_MS = 5000;

/** The reading's age in whole seconds ("just now", "7 s ago · not updating"); `stale` says whether it is old. */
export function ageOf(c: ItemCtx, out: { stale: boolean }): string {
  const l = c.l;
  if (l === undefined || l.t === 0) {
    out.stale = false;
    return c.t('bench.panel.noReading');
  }
  const ms = Math.max(0, c.clock.now() - l.t);
  const ago = ms < 2000 ? c.t('bench.panel.fresh') : ms < 100000 ? c.t('bench.panel.ago', { s: Math.floor(ms / 1000) }) : c.t('bench.panel.agoTime', { time: fmtDuration(ms) });
  out.stale = !c.read || ms > STALE_MS;
  return out.stale ? `${ago} · ${c.t('bench.panel.notLive')}` : ago;
}

const scratch = { stale: false };
const key = (k: string) => (c: ItemCtx): string => c.t(k);
const onOff = (c: ItemCtx, v: boolean | null): string => (v === null ? NONE : c.t(v ? 'bench.panel.on' : 'bench.panel.off'));

function channelItems(n: 0 | 1): Item[] {
  const vars = { n: n + 1 };
  return [
    {
      id: `set${n + 1}`, on: 'supply', live: false, label: (c) => c.t('bench.item.set', vars),
      text: (c) => {
        const ch = c.inst.supply?.channels[n];
        if (ch === undefined) return NONE;
        return `${ch.setV !== null ? fmtQuantity(ch.setV, 'V', c.units) : NONE} · ${ch.setI !== null ? fmtQuantity(ch.setI, 'A', c.units) : NONE}`;
      },
    },
    {
      id: `armed${n + 1}`, on: 'supply', live: false, label: (c) => c.t('bench.item.armed', vars),
      text: (c) => {
        const ch = c.inst.supply?.channels[n];
        return ch === undefined ? NONE : c.t(ch.armed ? 'bench.supply.armed' : 'bench.supply.notArmed');
      },
    },
    {
      id: `mode${n + 1}`, on: 'supply', live: false, label: (c) => c.t('bench.item.mode', vars),
      text: (c) => {
        const ch = c.inst.supply?.channels[n];
        return ch === undefined ? NONE : ch.mode === 'off' ? c.t('bench.panel.off') : ch.mode === '?' ? NONE : ch.mode;
      },
    },
  ];
}

/** Every item, in the order the back shows them. */
export const ITEMS: readonly Item[] = [
  { id: 'rows', on: 'any', live: true, label: key('bench.log.rows'), text: (c) => (c.l === undefined ? NONE : fmtCount(c.l.rows)) },
  {
    id: 'rate', on: 'any', live: true, label: (c) => c.t(c.inst.logging ? 'bench.log.rate' : 'bench.log.readRate'),
    text: (c) => (c.l === undefined ? NONE : (c.inst.logging ? c.l.rowsPerSecond : c.l.perSecond).toFixed(1)),
  },
  { id: 'size', on: 'any', live: true, label: key('bench.log.size'), text: (c) => (c.l === undefined ? NONE : fmtBytes(c.l.bytes)) },
  {
    id: 'perHour', on: 'any', live: true, label: key('bench.log.perHour'),
    text: (c) => fmtBytes(c.l !== undefined && c.inst.logging && c.l.bytesPerHour > 0 ? c.l.bytesPerHour : c.inst.estimateBytesPerHour),
  },
  { id: 'file', on: 'any', live: false, label: key('bench.log.file'), text: (c) => (c.inst.file !== null ? c.inst.file : NONE) },
  { id: 'fileRows', on: 'any', live: true, label: key('bench.item.fileRows'), text: (c) => (c.l === undefined || c.inst.file === null ? NONE : fmtCount(c.l.fileRows)) },
  { id: 'fileSize', on: 'any', live: true, label: key('bench.item.fileSize'), text: (c) => (c.l === undefined || c.inst.file === null ? NONE : fmtBytes(c.l.fileBytes)) },
  { id: 'age', on: 'any', live: true, label: key('bench.log.last'), text: (c) => ageOf(c, scratch) },
  { id: 'held', on: 'meter', live: true, label: key('bench.log.held'), help: 'bench.log.heldHelp', text: (c) => (c.l === undefined ? NONE : fmtCount(c.l.held)) },
  { id: 'missed', on: 'any', live: true, label: key('bench.log.missed'), help: 'bench.log.missedHelp', text: (c) => (c.l === undefined ? NONE : fmtCount(c.l.timeouts)) },
  { id: 'faults', on: 'any', live: true, label: key('bench.log.faults'), help: 'bench.log.faultsHelp', text: (c) => (c.l === undefined ? NONE : fmtCount(c.l.faults)) },
  { id: 'losses', on: 'any', live: false, label: key('bench.log.losses'), help: 'bench.log.lossesHelp', text: (c) => String(c.inst.losses) },
  { id: 'latency', on: 'any', live: true, label: key('bench.log.latency'), help: 'bench.log.latencyHelp', text: (c) => (c.l === undefined ? NONE : `${c.l.latencyMs.toFixed(1)} ms`) },
  { id: 'latencyMax', on: 'any', live: true, label: key('bench.item.latencyMax'), text: (c) => (c.l === undefined ? NONE : `${c.l.latencyMaxMs.toFixed(1)} ms`) },
  {
    id: 'autoRange', on: 'meter', live: false, label: key('bench.item.autoRange'),
    text: (c) => (c.inst.meter === null || c.inst.meter.autoRange === null ? NONE : c.t(c.inst.meter.autoRange ? 'bench.panel.auto' : 'bench.panel.fixed')),
  },
  {
    id: 'nullValue', on: 'meter', live: false, label: key('bench.item.nullValue'),
    text: (c) => (c.inst.meter === null || c.inst.meter.nullValue === null ? NONE : fmtQuantity(c.inst.meter.nullValue, meterUnit(c.inst.meter), c.units)),
  },
  { id: 'trig', on: 'meter', live: false, label: key('bench.item.trig'), text: (c) => (c.inst.meter === null || c.inst.meter.trigMode === '' ? NONE : c.inst.meter.trigMode) },
  { id: 'ownLog', on: 'meter', live: false, label: key('bench.item.ownLog'), text: (c) => (c.inst.meter === null ? NONE : onOff(c, c.inst.meter.logging)) },
  { id: 'master', on: 'supply', live: false, label: key('bench.supply.master'), text: (c) => (c.inst.supply === null ? NONE : onOff(c, c.inst.supply.master)) },
  ...channelItems(0),
  ...channelItems(1),
  { id: 'selected', on: 'supply', live: false, label: key('bench.item.selected'), text: (c) => (c.inst.supply === null ? NONE : String(c.inst.supply.selected)) },
  { id: 'firmware', on: 'any', live: false, label: key('bench.item.firmware'), text: (c) => (c.inst.firmware !== '' ? c.inst.firmware : NONE) },
  { id: 'port', on: 'any', live: false, label: key('bench.item.port'), text: (c) => (c.inst.port !== null ? c.inst.port : NONE) },
  // X2/X4: the browser's or the instrument's own text behind the status, here only and never as the main line.
  { id: 'raw', on: 'any', live: false, label: key('bench.item.raw'), help: 'bench.item.rawHelp', text: (c) => (c.inst.raw !== '' ? c.inst.raw : NONE) },
];

const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
const FOR_METER = ITEMS.filter((i) => i.on !== 'supply');
const FOR_SUPPLY = ITEMS.filter((i) => i.on !== 'meter');

/** The items of an instrument's kind; all that fit either while its state is not read yet. */
export function itemsFor(inst: InstrumentView): readonly Item[] {
  return inst.supply !== null || inst.driver === 'hmc8042' ? FOR_SUPPLY : FOR_METER;
}

/** Pinned ids as items, in the order pinned; ids that are unknown or of another kind are left out. */
export function pinnedItems(pins: readonly string[], inst: InstrumentView): Item[] {
  const supply = inst.supply !== null || inst.driver === 'hmc8042';
  const out: Item[] = [];
  for (const id of pins) {
    const item = BY_ID.get(id);
    if (item !== undefined && item.on !== (supply ? 'meter' : 'supply')) out.push(item);
  }
  return out;
}

/** The label of an item by id, for lists of pins where no instrument is at hand (the settings panel). */
export function itemLabel(id: string, t: TFunc): string {
  const item = BY_ID.get(id);
  if (item === undefined) return id;
  return id === 'rate' ? t('bench.log.readRate') : item.label({ t, inst: NO_INST, l: undefined, clock: Date, units: 'si', read: false });
}

/** One item's text by id, for a card face that places it itself (the Screen look's null and set values). */
export function itemText(id: string, c: ItemCtx): string {
  const item = BY_ID.get(id);
  return item === undefined ? NONE : item.text(c);
}

/** Warnings since the visitor last acknowledged them (X2's diagnostic history, W4): more than zero shows a mark on
 * the card and on the front. HOLD and the panel pause are not warnings. */
export function troubleCount(inst: InstrumentView): number {
  return inst.diag !== undefined ? inst.diag.unseen : 0;
}

const NO_INST = { logging: false } as InstrumentView;
