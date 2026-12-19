// Instrument control: the one seam through which the page would change an instrument (step U4). Framework-free.
//
// Instrument control is read-only today: the worker has no command that sets anything, and nothing here reaches
// it. A key of the bench view that would change the instrument asks `requestControl` and is refused; the page then
// says so beside the key. THE CONTROL STEP implements this function (hand the action to the worker's command
// policy, return what it answers) and the keys work: the list of actions below is everything a front panel asks for.

/** A meter's functions as the driver names them (`FUNC?`). */
export type MeterFunction = 'VOLT' | 'VOLT:AC' | 'CURR' | 'CURR:AC' | 'RES' | 'CAP' | 'TEMP' | 'DIOD';

export type ControlAction =
  | { kind: 'meter.function'; value: MeterFunction }
  | { kind: 'meter.range'; value: 'auto' | 'up' | 'down' }
  | { kind: 'meter.second' }
  | { kind: 'meter.rate' }
  | { kind: 'meter.autoZero' }
  | { kind: 'meter.inputZ' }
  | { kind: 'meter.null'; on: boolean }
  | { kind: 'meter.hold' }
  | { kind: 'meter.trigger' }
  | { kind: 'meter.measure'; what: 'limit' | 'logging' | 'power' }
  /** BL566b (D-S8): a key of the SENSOR menu: PT type, 2W/4W, unit, null. */
  | { kind: 'meter.sensor'; what: 'pt' | 'wires' | 'unit' | 'null' }
  | { kind: 'supply.select'; channel: 1 | 2 }
  | { kind: 'supply.voltage'; channel: 1 | 2 }
  | { kind: 'supply.current'; channel: 1 | 2 }
  | { kind: 'supply.fuse'; channel: 1 | 2 }
  | { kind: 'supply.arb'; channel: 1 | 2 }
  /** Arms or disarms one channel; the output is live only with the master on too. */
  | { kind: 'supply.output'; channel: 1 | 2; on: boolean }
  /** Puts every armed channel on the terminals, or takes them all off. */
  | { kind: 'supply.master'; on: boolean }
  /** The bench bar's "All outputs off": the master of every supply off. */
  | { kind: 'supply.allOff' }
  | { kind: 'supply.track' }
  | { kind: 'supply.trigger' }
  | { kind: 'supply.user'; slot: 1 | 2 }
  | { kind: 'supply.menu'; menu: 'arb' | 'advanced' | 'measure' }
  | { kind: 'panel.menu'; menu: 'save' }
  | { kind: 'panel.arrow'; dir: 'up' | 'down' | 'left' | 'right' }
  | { kind: 'panel.knob' }
  /** The knob turned by so many detents (24 a turn; positive is clockwise). */
  | { kind: 'knob.step'; steps: number };

export type ControlKind = ControlAction['kind'];

export type ControlResult = { ok: true } | { ok: false; reason: 'read-only' };

const READ_ONLY: ControlResult = { ok: false, reason: 'read-only' };

/** Whether an action puts a voltage on terminals, or takes it off: the keys that get a look of their own. */
export function isOutputAction(action: ControlAction): boolean {
  return action.kind === 'supply.output' || action.kind === 'supply.master' || action.kind === 'supply.allOff';
}

/**
 * Asks for a change to an instrument (`key` is `<model>:<serial>`, or '' for every instrument). Read-only today:
 * every action is refused and nothing is sent anywhere.
 */
export function requestControl(_key: string, _action: ControlAction): ControlResult {
  return READ_ONLY;
}
