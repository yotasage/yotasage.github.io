// A device preset's logger as a spec (D6), apart from the engine in logger.ts (S6e, D330): the page's example seeding
// (lib/serial/page/exampleSeed.ts) needs only this, and importing it from logger.ts brought the whole engine (Logger,
// LoggerSet, gate, rotate, throttle) into the page's first load. logger.ts re-exports it.

import type { LoggerPreset } from '../devices/index';
import type { LoggerSpec } from './logger';

export function fromPreset(p: LoggerPreset): LoggerSpec {
  const steps = [
    ...(p.include ? [{ kind: 'include' as const, text: p.include, regex: true }] : []),
    ...(p.exclude ? [{ kind: 'exclude' as const, text: p.exclude, regex: true }] : []),
  ];
  return {
    name: p.name,
    format: p.format,
    rule: { steps },
    captures: p.rule ? [{ kind: 'regex', pattern: p.rule }] : undefined,
    columns: p.columns,
    start: p.starts === 'open' ? { kind: 'now' } : { kind: 'manual' },
  };
}
