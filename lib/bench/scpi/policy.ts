// What may be sent in B1 (read only, decisions D35 to D37). Two gates, both in the session, so no code path gets
// round them: drivers send only lines whose every part is on their allow-list (exact text), and the raw console
// sends only plain queries that are not on a deny list.

export interface Policy {
  /** Every part of a line a driver may send: upper case, no leading colon, exactly as sent (`INST:NSEL 1`). */
  readonly allow: ReadonlySet<string>;
  /** The read-only queries the console may send, one per line: upper case, no leading colon. */
  readonly console: ReadonlySet<string>;
  /** K1 (D80): the named actions this link may send through `ScpiSession.action`; none when left out. */
  readonly actions?: ReadonlySet<ActionName>;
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

// --- K1 (D80): the action gate -----------------------------------------------------------------------------------
// Writes and file queries are never on a driver's allow-list. Each is a named action with exact patterns, sent only
// by `ScpiSession.action(name, line)`, which checks the line against that action's patterns and the session's
// policy's `actions`. The console never reaches them: `consoleRefusal` refuses anything that is not a plain query,
// and every `DATA` query. Later steps (M4, M5) send the clock and stick lines; the patterns are fixed here so one
// file holds every line the tool can write.

/** The named actions (D80). */
export type ActionName = 'stream-stop' | 'clock-set' | 'stick-list' | 'stick-read';

/** A file name as the meter lists it on its stick or in its memory: at most 12 characters, `.CSV` or `.TXT`. */
const FILE = '"[A-Z0-9_]{1,12}\\.(CSV|TXT)",(EXT|INT)';

/** Every line each action may send, as anchored patterns; nothing else is sent by an action. */
export const ACTIONS: Readonly<Record<ActionName, readonly RegExp[]>> = {
  // A meter left streaming by a dead tab (D34, D67): the only line sent to it before `*IDN?`.
  'stream-stop': [/^DATA:STREAM 0$/],
  // D75: the date and time of a whole second, then wait for it and read the error queue, then the panel back.
  'clock-set': [/^SYST:DATE 20\d\d,(0?[1-9]|1[0-2]),(0?[1-9]|[12]\d|3[01])$/, /^SYST:TIME ([01]?\d|2[0-3]),[0-5]?\d,[0-5]?\d$/, /^\*OPC\?$/, /^SYST:ERR\?$/, /^SYST:LOC$/],
  // D76: never `DATA:LIST?` without an argument (it hangs the queue), never `DATA:DEL` (rule 0).
  'stick-list': [/^DATA:LIST\? (EXT|INT)$/, new RegExp(`^DATA:POIN\\? ${FILE}$`), /^DATA:LOG:STAT\?$/],
  'stick-read': [new RegExp(`^DATA:DATA\\? ${FILE}$`), /^DATA:LOG:STAT\?$/],
};

/** M4: the actions sent only on the visitor's own request (Set clocks, the files on the meter): refused unless the
 * command that sends them opened them on that session (`ScpiSession.grant`) for its own lines, so neither polling,
 * nor connect, nor the console can send them, even on a link whose policy allows them. */
export const ON_REQUEST: ReadonlySet<ActionName> = new Set<ActionName>(['clock-set', 'stick-list', 'stick-read']);

/** Why an action's line is refused, or `null`. The line is judged exactly as it will be sent (no trimming, no case
 * change), the session's policy must allow the action at all, and (M4) an `ON_REQUEST` action must be `granted`. */
export function actionRefusal(name: ActionName, line: string, policy: Policy, granted?: (name: ActionName) => boolean): string | null {
  const patterns = ACTIONS[name];
  if (patterns === undefined) return `"${String(name)}" is not an action this version knows.`;
  if (policy.actions === undefined || !policy.actions.has(name)) return `The action "${name}" is not allowed on this link.`;
  if (ON_REQUEST.has(name) && (granted === undefined || !granted(name))) return `The action "${name}" is sent only on the visitor's own request.`;
  for (const p of patterns) if (p.test(line)) return null;
  return `"${line}" is not a line the action "${name}" sends.`;
}

// --- X9 (D81, review 4 finding 1): the lock on the real instruments ------------------------------------------------
// Set clocks, the files on the meter and Stop the stream were built and checked on simulated instruments only. Until
// the owner has run each once on his own instruments ("Before first real use" in notes-M4.md, notes-M5.md, and
// D67's first use), the worker refuses them on every link that is not to the in-page simulators (`#sim`), before
// anything is sent; the page shows them as unavailable with the same sentence. The fake Web Serial of the browser
// harness goes through the real transport, so it counts as real. Allowing one after the owner's first real run is
// one line: add its name here (`stick-list` and `stick-read` together for "Files on the meter").

/** The actions allowed on real instruments. Empty until the owner's first real runs. */
export const REAL_ACTIONS_ALLOWED: readonly ActionName[] = [];

/** The reason a locked action gives (the page says it in its own words, `bench.untried`). */
export const NOT_TRIED = 'Not tried on the real instruments yet: this waits for the owner’s first test.';

/** Why `name` is refused on a link (`simulated`: to the in-page simulators), or `null`. */
export function realRefusal(name: ActionName, simulated: boolean, allowed: readonly ActionName[] = REAL_ACTIONS_ALLOWED): string | null {
  return simulated || allowed.includes(name) ? null : NOT_TRIED;
}

/** X9 (review 4 finding 3): the USB id of an HMC8012 (Rohde & Schwarz `0aad`, product `00ff`). "Stop the stream" is
 * offered and sent only to a port with it: a stray numeric reply makes any port look "streaming". */
export const HMC8012_USB = '0aad:00ff';

/** A port found streaming is not identified yet: its session is on the identify list, which allows only the stop of
 * the stream as an action. */
export const STREAM_STOP_POLICY: Policy = {
  allow: IDENTIFY_POLICY.allow,
  console: IDENTIFY_POLICY.console,
  actions: new Set<ActionName>(['stream-stop']),
};
