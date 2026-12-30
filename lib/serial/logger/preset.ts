// A device preset's logger as a spec (D6), apart from the engine in lib/logging/logger.ts (S6e, D330): the page's
// example seeding (lib/serial/page/exampleSeed.ts) needs only this, and importing it from the engine brought all of that
// (Logger, LoggerSet, gate, rotate, throttle) into the page's first load.

import type { LoggerPreset } from '../devices/index';
import type { LoggerSpec } from '../../logging/logger';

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
