// Instrument control: the keys of the instruments' front panels, for the bench view (step U4). Framework-free.
// From Rohde & Schwarz's user manuals (HMC8012 v06 fig. 2.1, HMC804x v05 fig. 2.1 and 2.3; docs/bench/notes-U4.md):
// both fronts have the display at the left with six soft keys beside it, a block of 3 × 4 keys, a column of four
// (SETUP, SAVE RECALL, HELP, SHIFT), a knob with four arrow keys, and the terminals under the keys.
//
// Every key is one of three kinds, and the page shows which:
//   view     changes only what the page shows; works now.
//   control  would change the instrument: asks `requestControl` (control.ts), which refuses today.
//   local    makes sense at the instrument only; drawn, never pressed here.
// `link` is the one real action: the front panel given back or taken again (the worker's `panel`).

import type { ControlAction, MeterFunction } from './control';

export type KeyKind = 'view' | 'control' | 'local' | 'link';

export interface FrontKey {
  id: string;
  /** As printed on the key; a second line where the key has one. */
  legend: string;
  legend2?: string;
  /** What SHIFT makes of it (printed small above the key). */
  shift?: string;
  kind: KeyKind;
  /** An output key: it puts a voltage on terminals. */
  output?: true;
}

export type FrontKind = 'meter' | 'supply';

export interface FrontSpec {
  kind: FrontKind;
  /** The plain name of what it is, under the model's. */
  title: string;
  /** Twelve keys, row by row. */
  block: readonly FrontKey[];
}

const k = (id: string, legend: string, shift: string, kind: KeyKind, legend2?: string, output?: true): FrontKey =>
  ({ id, legend, legend2, shift, kind, output });

export const METER_FRONT: FrontSpec = {
  kind: 'meter',
  title: 'Digital multimeter',
  block: [
    k('dcv', 'DC V', '7', 'control'), k('acv', 'AC V', '8', 'control'), k('ohm', 'Ω', '9', 'control'),
    k('dci', 'DC I', '4', 'control'), k('aci', 'AC I', '5', 'control'), k('cap', 'CAP', '6', 'control'),
    k('sensor', 'SENSOR', '1', 'control'), k('diode', '', '2', 'control'), k('meas', 'MEAS', '3', 'view'),
    k('hold', 'HOLD', '0', 'control'), k('null', 'NULL', '.', 'control'), k('trig', 'TRIG', '−', 'control'),
  ],
};

export const SUPPLY_FRONT: FrontSpec = {
  kind: 'supply',
  title: 'Power supply',
  block: [
    k('ch1', 'CH1', '7', 'view'), k('ch2', 'CH2', '8', 'view'), k('user1', 'USER 1', '9', 'control'),
    k('out1', 'CH1', '4', 'control', 'ON/OFF', true), k('out2', 'CH2', '5', 'control', 'ON/OFF', true), k('user2', 'USER 2', '6', 'control'),
    k('arb', 'ARB', '1', 'control'), k('adv', 'ADV', '2', 'control'), k('meas', 'MEAS', '3', 'control'),
    k('master', 'MASTER', '0', 'control', 'ON/OFF', true), k('track', 'TRACK', '.', 'control'), k('trig', 'TRIG', '−', 'control'),
  ],
};

/** The column right of the block, the same on both fronts. */
export const SIDE_KEYS: readonly FrontKey[] = [
  k('setup', 'SETUP', '←', 'local'),
  k('save', 'SAVE', 'ESC', 'control', 'RECALL'),
  k('help', 'HELP', 'ENTER', 'view'),
  k('shift', 'SHIFT', '', 'local'),
];

export function frontOf(kind: FrontKind): FrontSpec {
  return kind === 'meter' ? METER_FRONT : SUPPLY_FRONT;
}

const METER_FUNCTIONS: Readonly<Record<string, MeterFunction>> = {
  dcv: 'VOLT', acv: 'VOLT:AC', dci: 'CURR', aci: 'CURR:AC', ohm: 'RES', cap: 'CAP', sensor: 'TEMP', diode: 'DIOD',
};

/** The key that is lit for a meter's function (`FUNC?`), '' when none is (frequency is a second function). */
export function functionKey(func: string): string {
  const f = func.toUpperCase();
  if (f === 'FRES') return 'ohm';
  if (f === 'CONT') return 'diode';
  if (f === 'SENS') return 'sensor';
  for (const id in METER_FUNCTIONS) if (METER_FUNCTIONS[id] === f) return id;
  return '';
}

/** What the page knows of an instrument when a key is pressed (toggles ask for the other state). */
export interface FrontState {
  nullOn: boolean;
  armed: readonly [boolean, boolean];
  master: boolean;
  /** The channel the page's soft keys refer to. */
  channel: 1 | 2;
}

/** The action a control key asks for; null for a key of another kind, or one this front does not have. */
export function keyAction(kind: FrontKind, id: string, s: FrontState): ControlAction | null {
  switch (id) {
    case 'save': return { kind: 'panel.menu', menu: 'save' };
    case 'up': case 'down': case 'left': case 'right': return kind === 'meter' && (id === 'up' || id === 'down') ? null : { kind: 'panel.arrow', dir: id };
    case 'knob': return { kind: 'panel.knob' };
  }
  if (kind === 'meter') {
    const f = METER_FUNCTIONS[id];
    if (f !== undefined) return { kind: 'meter.function', value: f };
    switch (id) {
      case 'hold': return { kind: 'meter.hold' };
      case 'null': return { kind: 'meter.null', on: !s.nullOn };
      case 'trig': return { kind: 'meter.trigger' };
      case 'range.auto': return { kind: 'meter.range', value: 'auto' };
      case 'range.up': return { kind: 'meter.range', value: 'up' };
      case 'range.down': return { kind: 'meter.range', value: 'down' };
      case 'second': return { kind: 'meter.second' };
      case 'rate': return { kind: 'meter.rate' };
      case 'autozero': return { kind: 'meter.autoZero' };
      case 'inputz': return { kind: 'meter.inputZ' };
      case 'limit': case 'logging': case 'power': return { kind: 'meter.measure', what: id };
      case 'sens.pt': return { kind: 'meter.sensor', what: 'pt' };
      case 'sens.wires': return { kind: 'meter.sensor', what: 'wires' };
      case 'sens.unit': return { kind: 'meter.sensor', what: 'unit' };
      case 'sens.null': return { kind: 'meter.sensor', what: 'null' };
    }
    return null;
  }
  switch (id) {
    case 'out1': return { kind: 'supply.output', channel: 1, on: !s.armed[0] };
    case 'out2': return { kind: 'supply.output', channel: 2, on: !s.armed[1] };
    case 'master': return { kind: 'supply.master', on: !s.master };
    case 'user1': return { kind: 'supply.user', slot: 1 };
    case 'user2': return { kind: 'supply.user', slot: 2 };
    case 'arb': return { kind: 'supply.menu', menu: 'arb' };
    case 'adv': return { kind: 'supply.menu', menu: 'advanced' };
    case 'meas': return { kind: 'supply.menu', menu: 'measure' };
    case 'track': return { kind: 'supply.track' };
    case 'trig': return { kind: 'supply.trigger' };
    case 'volt': return { kind: 'supply.voltage', channel: s.channel };
    case 'curr': return { kind: 'supply.current', channel: s.channel };
    case 'chfuse': return { kind: 'supply.fuse', channel: s.channel };
    case 'charb': return { kind: 'supply.arb', channel: s.channel };
  }
  return null;
}

/** The arrow keys and the knob. On the HMC8012 the up and down arrows do nothing (manual 4.2.2). */
export function arrowKind(kind: FrontKind, id: string): KeyKind {
  return kind === 'meter' && (id === 'up' || id === 'down') ? 'local' : 'control';
}

export interface SoftKey {
  id: string;
  /** As the display's soft-key column writes it. */
  label: string;
  kind: KeyKind;
}

export type SoftMenu = 'main' | 'meas';
export const SOFT_PAGES = 2;

const s = (id: string, label: string, kind: KeyKind): SoftKey => ({ id, label, kind });

/**
 * The five labels beside the display, top to bottom (null: an empty place). The main menu has two pages (PAGE
 * flips them, as on the instruments); a meter's MEAS key opens its own, left with the back key under the five.
 * `remote` is whether the instrument is read now (it stays in Local all the same, D57): the link key then pauses the
 * tool's reading ("Pause Read"), else it resumes it ("Resume Read"). BL566b (D-S8): a meter on SENSOR (`sensor`) has
 * the meter's own SENSOR menu on the first page (PT Type, Connection, Unit, Null) and PAGE in the fifth place, which
 * the meter leaves empty: the tool needs it to reach the second page, where Auto Zero and Input Imp. (DC V's) are left
 * out.
 */
export function softKeys(kind: FrontKind, menu: SoftMenu, page: number, remote: boolean, statsOn: boolean, sensor = false): readonly (SoftKey | null)[] {
  const link = s('link', remote ? 'Pause Read' : 'Resume Read', 'link');
  const flip = s('page', `PAGE ${page + 1}|${SOFT_PAGES}`, 'view');
  if (kind === 'meter') {
    if (menu === 'meas') return [s('stats', statsOn ? 'Stats on' : 'Stats off', 'view'), statsOn ? s('stats.reset', 'Reset', 'view') : null, s('limit', 'Limit', 'control'), s('logging', 'Logging', 'control'), s('power', 'Power', 'control')];
    if (sensor) {
      return page === 0
        ? [s('sens.pt', 'PT Type', 'control'), s('sens.wires', 'Connection', 'control'), s('sens.unit', 'Unit', 'control'), s('sens.null', 'Null', 'control'), flip]
        : [s('rate', 'ADC Rate', 'control'), null, null, link, flip];
    }
    return page === 0
      ? [s('range.auto', 'Auto Range', 'control'), s('range.up', 'Range Up', 'control'), s('range.down', 'Range Down', 'control'), s('second', '2nd Function', 'control'), flip]
      : [s('rate', 'ADC Rate', 'control'), s('autozero', 'Auto Zero', 'control'), s('inputz', 'Input Imp.', 'control'), link, flip];
  }
  return page === 0
    ? [s('volt', 'Voltage', 'control'), s('curr', 'Current', 'control'), s('charb', 'Arb', 'control'), s('chfuse', 'Fuse', 'control'), flip]
    : [null, null, null, link, flip];
}

/** Every key id of a front that a visitor can press, for the checks: block, side, arrows, knob and all soft keys (a
 * meter's SENSOR menu too). */
export function allKeyIds(kind: FrontKind): string[] {
  const out = [...frontOf(kind).block.map((x) => x.id), ...SIDE_KEYS.map((x) => x.id), 'up', 'down', 'left', 'right', 'knob', 'back', 'standby'];
  const menus: SoftMenu[] = kind === 'meter' ? ['main', 'meas'] : ['main'];
  for (const m of menus) for (let p = 0; p < (m === 'main' ? SOFT_PAGES : 1); p++) for (const on of [false, true]) for (const sensor of kind === 'meter' ? [false, true] : [false]) for (const key of softKeys(kind, m, p, true, on, sensor)) if (key !== null && !out.includes(key.id)) out.push(key.id);
  return out;
}
