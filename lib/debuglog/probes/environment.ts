// The environment (category `environment`), once at start: the user agent, cores, memory class, language, time
// zone, screen size and pixel ratio when given, and anything the tool adds (`extra`: its commit, its settings); then,
// where `navigator.userAgentData` has it, a second line with the platform version (Windows 11 is 13 and up), the
// architecture and the full browser versions.

import type { DetailValue } from '../format';
import type { DebugProbe, DebugRecorder } from '../host';
import { errorText } from '../host';

export interface UaDataLike {
  brands?: readonly { brand: string; version: string }[];
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?(hints: string[]): Promise<Record<string, unknown>>;
}
export interface NavigatorLike {
  userAgent?: string;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  language?: string;
  languages?: readonly string[];
  userAgentData?: UaDataLike;
}
export interface ScreenLike {
  width: number;
  height: number;
  availWidth?: number;
  availHeight?: number;
  colorDepth?: number;
}

export interface EnvironmentOptions {
  source: string;
  navigator: NavigatorLike | null | undefined;
  timeZone?: string;
  screen?: ScreenLike | null;
  pixelRatio?: number;
  extra?: Readonly<Record<string, DetailValue>>;
}

const HINTS = ['platformVersion', 'fullVersionList', 'architecture', 'bitness'];

const brandsText = (list: unknown): string | undefined =>
  Array.isArray(list)
    ? list.map((b: { brand?: unknown; version?: unknown }) => `${String(b.brand)} ${String(b.version)}`).join(', ')
    : undefined;

/** Windows' version from Client Hints' platformVersion (13 and up is Windows 11). */
export function windowsName(platform: unknown, platformVersion: unknown): string | undefined {
  if (platform !== 'Windows' || typeof platformVersion !== 'string') return undefined;
  const major = Number.parseInt(platformVersion, 10);
  if (!Number.isFinite(major)) return undefined;
  return major >= 13 ? 'Windows 11' : major > 0 ? 'Windows 10' : 'Windows 7/8/8.1';
}

export class EnvironmentProbe implements DebugProbe {
  readonly category = 'environment' as const;
  readonly name = 'environment';
  private readonly opts: EnvironmentOptions;
  private gen = 0;

  constructor(opts: EnvironmentOptions) {
    this.opts = opts;
  }

  start(rec: DebugRecorder): void {
    const gen = ++this.gen;
    const o = this.opts;
    const nav = o.navigator ?? null;
    const d: Record<string, DetailValue> = {};
    if (nav === null) d.navigator = 'unavailable';
    else {
      d.user_agent = nav.userAgent;
      d.cores = nav.hardwareConcurrency;
      d.memory_gb = nav.deviceMemory;
      d.language = nav.language;
      if (nav.languages !== undefined) d.languages = nav.languages.join(',');
      const ua = nav.userAgentData;
      if (ua !== undefined) {
        d.platform = ua.platform;
        d.mobile = ua.mobile;
        d.brands = brandsText(ua.brands);
      }
    }
    d.time_zone = o.timeZone;
    if (o.screen) {
      d.screen = `${o.screen.width}x${o.screen.height}`;
      if (o.screen.availWidth !== undefined) d.screen_avail = `${o.screen.availWidth}x${o.screen.availHeight}`;
      d.color_depth = o.screen.colorDepth;
    }
    if (o.pixelRatio !== undefined) d.pixel_ratio = o.pixelRatio;
    if (o.extra) Object.assign(d, o.extra);
    rec.line(rec.clock.now(), o.source, 'environment', 'environment', d);
    const ua = nav?.userAgentData;
    if (ua === undefined || typeof ua.getHighEntropyValues !== 'function') {
      rec.line(rec.clock.now(), o.source, 'environment', 'unavailable', { probe: this.name, what: 'userAgentData.getHighEntropyValues' });
      return;
    }
    let p: Promise<Record<string, unknown>>;
    try {
      p = ua.getHighEntropyValues(HINTS);
    } catch (e) {
      p = Promise.reject(e);
    }
    p.then(
      (v) => {
        if (gen !== this.gen) return;
        rec.line(rec.clock.now(), o.source, 'environment', 'environment-ua', {
          platform: typeof v.platform === 'string' ? v.platform : ua.platform,
          platform_version: typeof v.platformVersion === 'string' ? v.platformVersion : undefined,
          os: windowsName(v.platform ?? ua.platform, v.platformVersion),
          architecture: typeof v.architecture === 'string' ? v.architecture : undefined,
          bitness: typeof v.bitness === 'string' ? v.bitness : undefined,
          versions: brandsText(v.fullVersionList),
        });
      },
      (e: unknown) => {
        if (gen === this.gen) rec.line(rec.clock.now(), o.source, 'environment', 'unavailable', { probe: this.name, what: 'userAgentData.getHighEntropyValues', error: errorText(e) });
      },
    );
  }

  stop(): void {
    this.gen++;
  }
}
