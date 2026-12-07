/**
 * Names of Tektronix `.siqh` header and `.siqd` data files (N1d-2), apart from the reader (stream/tekIq.ts) so the page's
 * pairing (components/Plotter/rtbFiles.ts) does not load it.
 */

export const SIQ_HEADER_NAME = /\.siqh$/i;
export const SIQ_DATA_NAME = /\.siqd$/i;

/** The other file of a `.siqh`/`.siqd` pair by name, keeping the extension's case. */
export function siqPartner(name: string): string {
  const dot = name.lastIndexOf('.');
  const base = dot >= 0 ? name.slice(0, dot) : name;
  const ext = dot >= 0 ? name.slice(dot + 1) : '';
  const other = ext.toLowerCase() === 'siqd' ? 'siqh' : 'siqd';
  return `${base}.${ext !== '' && ext === ext.toUpperCase() ? other.toUpperCase() : other}`;
}
