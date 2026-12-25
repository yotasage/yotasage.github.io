// C6 (Remove an instrument; docs/bench/ui-combine-answers.md): the instruments the visitor removed are hidden, not
// forgotten. They are kept in `instruments.json` with the remembered ones (`hidden`, and for a simulated one
// `simulated`), never listed and never connected: a port whose instrument is not known yet is asked `*IDN?` as
// always and, when the serial number is hidden, given `SYST:LOC` and closed (links.ts `refuse`), and that port is
// not opened again in the visit (scan.ts). Remove's option, and "Forget completely" in the Settings tab, give up the
// browser's permission for the port (`SerialPort.forget()`) when the port is there, else when it is next identified
// (`forgetPort`; a record forgotten completely meanwhile is `gone`: listed nowhere, dropped once that is done).
// The core keeps the commands (hide, show, forgetHidden); this file has what they share with the scan and the view.

import type { Nicknames } from './names';
import { errorText, type HiddenView } from './protocol';
import type { PortScan } from './scan';
import type { PortRec, Remembered } from './state';

/** Whether an instrument is never listed or connected: hidden, or forgotten while its port was away. */
export function hiddenRecord(r: Remembered | undefined): boolean {
  return r !== undefined && (r.hidden === true || r.gone === true);
}

/** In the Settings tab's list: hidden, not forgotten completely. */
export function listedHidden(r: Remembered): boolean {
  return r.hidden === true && r.gone !== true;
}

/** The Settings tab's list, by key. */
export function hiddenViews(remembered: ReadonlyMap<string, Remembered>, scan: PortScan, names: Nicknames): HiddenView[] {
  const out: HiddenView[] = [];
  for (const r of remembered.values()) {
    if (!listedHidden(r)) continue;
    out.push({
      key: r.key, model: r.model, serial: r.serial, nickname: names.get(r.key), simulated: r.simulated === true, lastSeen: r.lastSeen, present: scan.recOf(r.key) !== undefined,
      forgetPort: r.forgetPort === true,
    });
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Gives up the browser's permission for a port that is not open; the port leaves the list. False (and a problem
 * that says so) when the browser has no `forget()` or it failed; a simulated port has nothing to give up. */
export async function dropPermission(scan: PortScan, rec: PortRec, problem: (text: string) => void): Promise<boolean> {
  const h = rec.handle;
  if (h.simulated) return false;
  try {
    if (h.forget === undefined || !(await h.forget())) {
      problem(`${h.label}: this browser cannot give up the permission for a port; it can be taken away in the browser's site settings.`);
      return false;
    }
  } catch (e) {
    problem(`${h.label}: the permission for the port could not be given up: ${errorText(e)}`);
    return false;
  }
  scan.drop(rec);
  return true;
}
