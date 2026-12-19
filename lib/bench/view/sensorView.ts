// Instrument control: an HMC8012's SENSOR (temperature) set-up as the page writes it (BL566b, docs/bench/notes-BL566-R0.md
// D-S6 to D-S8). Framework-free; the engine reads the set-up (BL566a, drivers/hmc8012sensor.ts).
//
// The Screen look writes the PT type and the connection as two marks where DC V writes its null (`PT100`, `RTD 2W`),
// the Standard look one quiet line (`PT100 · 2-wire · °F`), the bench view's front the meter's own SENSOR menu: PT
// Type, Connection, Unit and Null with the instrument's state on their second lines.

import type { TFunc } from '../../ui/i18n';
import type { MeterState } from '../drivers/hmc8012';
import { SENSOR_END_NOTE, SENSOR_START_NOTE, SENSOR_TEXT } from '../drivers/hmc8012sensor';
import { fmtQuantity, meterUnit, type Units } from './format';

export { SENSOR_TEXT };

type SensorMeter = Pick<MeterState, 'func' | 'sensor' | 'nullOn' | 'nullValue'>;

/** The two marks of the Screen look: the PT type and `RTD 2W` (`RTD 4W` for 4-wire, the meter's FRTD). */
export function sensorMarks(m: SensorMeter): readonly [string, string] | null {
  const s = m.sensor;
  return s === null || s === undefined ? null : [s.pt, `RTD ${s.wires}W`];
}

/** The null as the page writes it in the meter's unit (`0.5 °F`), or null while it is off or not known. */
export function sensorNull(m: SensorMeter, units: Units): string | null {
  return m.nullOn === true && m.nullValue !== null ? fmtQuantity(m.nullValue, meterUnit(m), units) : null;
}

/** The Standard look's line: `PT100 · 2-wire · °F`, and the null while it is on. */
export function sensorLine(m: SensorMeter, t: TFunc, units: Units): string {
  const s = m.sensor;
  if (s === null || s === undefined) return '';
  const parts = [s.pt, t(s.wires === 4 ? 'bench.sensor.wires4' : 'bench.sensor.wires2'), meterUnit(m)];
  const n = sensorNull(m, units);
  if (n !== null) parts.push(`${t('bench.panel.null')} ${n}`);
  return parts.join(' · ');
}

/** The SENSOR menu's soft keys (D-S8), as fronts.ts `softKeys` names them. */
export const SENSOR_KEYS = ['sens.pt', 'sens.wires', 'sens.unit', 'sens.null'] as const;

/** A SENSOR soft key's second line: the instrument's state, as its own screen writes it (`PT100`, `2W`, `°F`, the
 * null or `Off`); '' for any other key or a meter not on SENSOR. Connection's line names the set one; the front
 * draws both with the set one marked. */
export function sensorSoftSub(id: string, m: SensorMeter, units: Units): string {
  const s = m.sensor;
  if (s === null || s === undefined) return '';
  switch (id) {
    case 'sens.pt': return s.pt;
    case 'sens.wires': return `${s.wires}W`;
    case 'sens.unit': return meterUnit(m);
    case 'sens.null': return sensorNull(m, units) ?? 'Off';
  }
  return '';
}

/** The page's words for the engine's SENSOR? diagnostics (worker/diagnostics.ts writes them in English): the key of
 * the same sentence in the page's language, or null for any other message. */
export function sensorNoteKey(message: string): string | null {
  return message === SENSOR_START_NOTE ? 'bench.diag.m.sensor' : message === SENSOR_END_NOTE ? 'bench.diag.m.sensorEnd' : null;
}
