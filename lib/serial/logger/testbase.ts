// Values and helpers for tests of the logging engine that need nothing of a tool: a fixed clock time, a time zone with
// the EU's daylight-saving rules (so tests do not depend on the machine's zone) and a small RFC 4180 reader.

import type { TimeZone } from './format';

/** 2026-03-28 12:00 at +01:00: the day before the EU's spring change (2026-03-29 01:00 UTC). */
export const BASE = Date.UTC(2026, 2, 28, 11);

function lastSunday(year: number, month: number): number {
  const d = new Date(Date.UTC(year, month + 1, 0));
  return Date.UTC(year, month, d.getUTCDate() - d.getUTCDay(), 1);
}

/** Central European time by the EU's rules: summer time from the last Sunday of March to that of October, 01:00 UTC. */
export function euZone(standard = 60): TimeZone {
  return {
    offset(wall: number): number {
      const y = new Date(wall).getUTCFullYear();
      return wall >= lastSunday(y, 2) && wall < lastSunday(y, 9) ? standard + 60 : standard;
    },
  };
}

/** Rows of a CSV text (RFC 4180, any line end); lines starting with # outside quotes are skipped. */
export function csvRows(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let atStart = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (atStart && c === '#') {
      while (i < text.length && text[i] !== '\n') i++;
      continue;
    }
    atStart = false;
    if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      atStart = true;
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
