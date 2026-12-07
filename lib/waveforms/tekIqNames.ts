/**
 * Names of Tektronix header and data file pairs: `.siqh` + `.siqd` (N1d-2) and `.r3h` + `.r3a` (N1d-3), apart from
 * the readers (stream/tekIq.ts, stream/tekR3f.ts) so the page's pairing (components/Plotter/rtbFiles.ts) does not load
 * them.
 */

export const SIQ_HEADER_NAME = /\.siqh$/i;
export const SIQ_DATA_NAME = /\.siqd$/i;
export const R3_HEADER_NAME = /\.r3h$/i;
export const R3_DATA_NAME = /\.r3a$/i;

const PARTNER: Readonly<Record<string, string>> = { siqh: 'siqd', siqd: 'siqh', r3h: 'r3a', r3a: 'r3h' };

/** The other file of a `.siqh`/`.siqd` or `.r3h`/`.r3a` pair by name, keeping the extension's case. */
export function tekPartner(name: string): string {
  const dot = name.lastIndexOf('.');
  const base = dot >= 0 ? name.slice(0, dot) : name;
  const ext = dot >= 0 ? name.slice(dot + 1) : '';
  const other = PARTNER[ext.toLowerCase()] ?? 'siqd';
  return `${base}.${ext !== '' && ext === ext.toUpperCase() ? other.toUpperCase() : other}`;
}

/** The other file of a `.siqh`/`.siqd` pair by name (N1d-2's name for `tekPartner`). */
export const siqPartner = tekPartner;
