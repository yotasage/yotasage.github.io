// Which examples have been set up (S6c1, D280), kept under `serial.examplesSeen`: on the page's first load (useReading),
// apart from exampleSeed.ts, which the model part loads with the logger entries' helpers (V2a, D560). Framework-free.

export const EXAMPLES_SEEN_KEY = 'serial.examplesSeen';

/** The examples already set up (device ids); a bad or missing value is none. */
export function readSeen(raw: string | null | undefined): Set<string> {
  try {
    const x: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string' && v.length <= 64).slice(0, 64) : []);
  } catch {
    return new Set();
  }
}

export const writeSeen = (seen: ReadonlySet<string>): string => JSON.stringify([...seen]);
