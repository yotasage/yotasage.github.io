// What may be sent in B1 (read only, decisions D35 to D37). Two gates, both in the session, so no code path gets
// round them: drivers send only lines whose every part is on their allow-list (exact text), and the raw console
// sends only plain queries that are not on a deny list.

export interface Policy {
  /** Every part of a line a driver may send: upper case, no leading colon, exactly as sent (`INST:NSEL 1`). */
  readonly allow: ReadonlySet<string>;
  /** The read-only queries the console may send, one per line: upper case, no leading colon. */
  readonly console: ReadonlySet<string>;
}

/** The parts of a line, as the instrument sees them: split on `;`, trimmed, leading colon off, upper case. */
export function parts(line: string): string[] {
  const out = line.split(';');
  for (let i = 0; i < out.length; i++) {
    let p = out[i].trim().toUpperCase();
    if (p.charCodeAt(0) === 58) p = p.slice(1);
    out[i] = p;
  }
  return out;
}

const BAD_BYTES = /[^\x20-\x7e]/;

/** Why a driver's line is refused, or `null` when every part is on the allow-list. */
export function refusal(line: string, policy: Policy): string | null {
  if (BAD_BYTES.test(line)) return 'The command holds a character that is not plain text.';
  for (const p of parts(line)) {
    if (!policy.allow.has(p)) return p === '' ? 'The command is empty.' : `"${p}" is not on the list of commands this version sends.`;
  }
  return null;
}

/** Never from the console, whatever a list says: these read files, the screen or the instrument's own log, or
 * reconfigure it (`MEAS` on the HMC8012), and `LOG`/`DATA` queries froze the HMC8042's USB interface. */
const CONSOLE_NEVER: readonly string[] = ['MEAS', 'READ', 'DATA', 'HCOP', 'LOG'];

/** Why the console's line is refused, or `null`. One query per line: no `;` (`*RST;*IDN?` ends in `?` too), no
 * line break, no argument, and only a query on the policy's read-only list. */
export function consoleRefusal(line: string, policy: Policy): string | null {
  if (line.indexOf(';') >= 0) return 'One query per line: ";" is not sent in this version.';
  if (BAD_BYTES.test(line)) return 'The command holds a line break or a character that is not plain text.';
  let p = line.trim().toUpperCase();
  if (p.charCodeAt(0) === 58) p = p.slice(1);
  if (p === '') return 'The command is empty.';
  if (p.charCodeAt(p.length - 1) !== 63) return `"${p}" is not a query. This version only sends queries, which end in "?".`;
  for (const m of p.slice(0, -1).split(':')) {
    for (const never of CONSOLE_NEVER) if (m.startsWith(never)) return `${never} queries are not sent in this version: they can change or block the instrument.`;
  }
  if (!policy.console.has(p)) return `"${p}" is not on the list of read-only queries this version sends.`;
  return null;
}

/** Before the instrument is known: only its name and its error queue. Also the generic driver's whole list. */
export const IDENTIFY_POLICY: Policy = {
  allow: new Set(['*IDN?', 'SYST:ERR?']),
  console: new Set(['*IDN?', 'SYST:ERR?']),
};
