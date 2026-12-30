// Small text rules several parts of the logging engine share, in a file without imports so that a format or a rule
// does not load the captures.

/** Plain text as the source of a regex that finds it. */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

/** A decimal (optionally signed, with exponent) or hex number as text. */
export const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$|^[-+]?0[xX][0-9a-fA-F]+$/;
/** A number literal JSON accepts as it is. */
export const JSON_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/;
