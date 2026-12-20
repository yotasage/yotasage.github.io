/**
 * K15 (BL273): a limit's rows as the visitor types or pastes them from a datasheet, one per line: "from–to limit"
 * (a code range; "from to limit", "from..to: limit" and a single code "code limit" too) or, for a curve, "code limit".
 * Numbers take a decimal point or comma; "±", ":" and "=" are ignored; empty lines and lines starting with "#" are
 * skipped. Framework-free; only the Inspector's limits editor loads it.
 */
import type { LimitRow } from './limits';

/** At most this many rows (they travel in the link, `LINK_MAX_CHARS`). */
export const LIMIT_ROWS_MAX = 64;

export interface ParsedRows {
  rows: LimitRow[];
  /** 1-based numbers of the lines not read. */
  bad: number[];
  /** More rows than `LIMIT_ROWS_MAX` were given (the rest left out). */
  cut: boolean;
}

const num = (s: string): number => (/^[+]?(\d+(?:[.,]\d*)?|[.,]\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s.replace(',', '.')) : NaN);

/** One line's numbers: ranges "a-b", "a–b", "a..b" made two numbers; split on spaces, tabs and semicolons, or on
 *  commas when nothing else separates them. */
function numbers(line: string): number[] {
  const t = line.replace(/[±:=]/g, ' ').replace(/(\d)\s*(?:–|—|\.\.|-)\s*(\d)/g, '$1 $2').trim();
  let parts = t.split(/[\s;]+/).filter(Boolean);
  if (parts.length === 1 && parts[0].includes(',')) parts = parts[0].split(',').filter(Boolean);
  return parts.map(num);
}

/** The rows of `text` (`curve`: points "code limit"; else ranges). */
export function parseLimitRows(text: string, curve: boolean): ParsedRows {
  const rows: LimitRow[] = [];
  const bad: number[] = [];
  let cut = false;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const n = numbers(line);
    const ok = n.every(Number.isFinite) && (n.length === 2 || (!curve && n.length === 3));
    const v = n[n.length - 1];
    const a = n[0];
    const b = n.length === 3 ? n[1] : n[0];
    if (!ok || !Number.isInteger(a) || !Number.isInteger(b) || Math.abs(a) >= 2 ** 31 || Math.abs(b) >= 2 ** 31 || !(v > 0) || v > 1e6) {
      bad.push(i + 1);
      return;
    }
    if (rows.length >= LIMIT_ROWS_MAX) {
      cut = true;
      return;
    }
    rows.push({ from: Math.min(a, b), to: Math.max(a, b), v });
  });
  if (curve) rows.sort((p, q) => p.from - q.from);
  return { rows, bad, cut };
}

const plain = (v: number) => String(Number(v.toPrecision(9)));

/** Rows as text again, one per line ("from–to limit", a single code "code limit"). */
export const limitRowsText = (rows: readonly LimitRow[], curve: boolean): string =>
  rows.map((r) => (curve || r.from === r.to ? `${r.from} ${plain(r.v)}` : `${r.from}–${r.to} ${plain(r.v)}`)).join('\n');

/** The codes the rows cover, lowest and highest. */
export function rowsSpan(rows: readonly LimitRow[]): [number, number] | null {
  if (!rows.length) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rows) {
    lo = Math.min(lo, r.from);
    hi = Math.max(hi, r.to);
  }
  return [lo, hi];
}
