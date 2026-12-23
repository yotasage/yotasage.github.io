// A source's device-time rule (D8). A file of its own because capture.ts is on the page's first load (B-JS) and only the
// worker reads device times by a source's rule.

import { parseDeviceTime, regexGroups, type DeviceTimeFormat } from './capture';

/**
 * A source's device-time rule (D8): a regex with a `devtime` group (seconds, ms or h:mm:ss) or with groups `h`, `m`,
 * `s` and `ms` (each optional). `read` gives seconds or NaN.
 */
export class DeviceTimeRule {
  private readonly re: RegExp;
  private readonly dev: number;
  private readonly parts: number[];

  constructor(pattern: string, private readonly format?: DeviceTimeFormat) {
    this.re = new RegExp(pattern);
    const g = regexGroups(pattern);
    this.dev = g.indexOf('devtime');
    this.parts = ['h', 'm', 's', 'ms'].map((n) => g.indexOf(n));
  }

  read(text: string): number {
    const m = this.re.exec(text);
    if (m === null) return NaN;
    if (this.dev > 0) return parseDeviceTime(m[this.dev], this.format);
    const [h, mi, s, ms] = this.parts;
    let any = false;
    let t = 0;
    const add = (i: number, k: number): void => {
      if (i > 0 && m[i] !== undefined) {
        any = true;
        t += Number(m[i]) * k;
      }
    };
    add(h, 3600);
    add(mi, 60);
    add(s, 1);
    add(ms, 0.001);
    return any ? t : NaN;
  }
}
