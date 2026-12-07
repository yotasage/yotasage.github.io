/**
 * Day marks (O4b, milestones-2.md O4 item 3): a thin vertical line at every local midnight inside the view while X
 * shows clock time, labelled with the weekday and date ("Sat 2026-12-06", NB "lør. 2026-12-06"). Pure, so the scene
 * (scene/figure.ts → display.ts: the canvas and the SVG, PDF and PNG exports) and the page's harness attribute agree.
 *
 * The weekday's language is the page's: a module setting (`setDayMarkLang`), set on the page and, in the data worker,
 * from the document message (`lang`), so the scene needs no language of its own.
 */

/** Views longer than this have dates on every tick: no day marks. */
export const DAY_MARKS_MAX_DAYS = 60;
const DAY = 86400;

export type DayMarkLang = 'en' | 'nb';
let lang: DayMarkLang = 'en';

/** The weekday's language of the labels made from now on. */
export function setDayMarkLang(l: DayMarkLang): void {
  lang = l === 'nb' ? 'nb' : 'en';
}

export function dayMarkLang(): DayMarkLang {
  return lang;
}

const WEEKDAYS: Readonly<Record<DayMarkLang, readonly string[]>> = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  nb: ['søn.', 'man.', 'tir.', 'ons.', 'tor.', 'fre.', 'lør.'],
};

const p2 = (n: number) => (n < 10 ? `0${n}` : String(n));

/** "Sat 2026-12-06" of the local day starting at epoch second `epoch`. */
export function dayMarkLabel(epoch: number, l: DayMarkLang = lang): string {
  const d = new Date(epoch * 1000);
  return `${WEEKDAYS[l][d.getDay()]} ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/**
 * The epoch seconds of the local midnights in [origin + lo, origin + hi] (a day that starts at 01:00 by a DST change
 * at midnight is marked where it starts); none when the span is over `DAY_MARKS_MAX_DAYS` days or not finite.
 */
export function localMidnights(lo: number, hi: number, origin: number): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !Number.isFinite(origin) || hi < lo) return [];
  if (hi - lo > DAY_MARKS_MAX_DAYS * DAY) return [];
  const t0 = origin + lo;
  const t1 = origin + hi;
  const first = new Date(t0 * 1000);
  if (Number.isNaN(first.getTime())) return [];
  const d = new Date(first.getFullYear(), first.getMonth(), first.getDate());
  if (d.getTime() / 1000 < t0) d.setDate(d.getDate() + 1);
  const out: number[] = [];
  for (let i = 0; i <= DAY_MARKS_MAX_DAYS + 1; i++) {
    const s = d.getTime() / 1000;
    if (s > t1) break;
    out.push(s);
    d.setDate(d.getDate() + 1);
    d.setHours(0, 0, 0, 0);
  }
  return out;
}

export interface DayMark {
  /** X value (seconds after the origin). */
  value: number;
  label: string;
}

/** The day marks of an X view [lo, hi] of a clock axis whose X = 0 is epoch second `origin`. */
export function dayMarks(lo: number, hi: number, origin: number | null | undefined, l: DayMarkLang = lang): DayMark[] {
  if (origin === null || origin === undefined) return [];
  return localMidnights(lo, hi, origin).map((s) => ({ value: s - origin, label: dayMarkLabel(s, l) }));
}
