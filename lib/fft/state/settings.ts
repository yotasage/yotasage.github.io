// Shareable settings hash (#s=<base64url>), localStorage presets,
// and bidirectional ?fs=&f0=&n= query bridge with /simsetup/main.
// Security: never serializes raw sample data; caps hash at 4 KiB; strips prototype keys.

import type {
  EstimatorKind,
  PlotThemeId,
  Setup,
  SpectrumScale,
  WindowKind,
  YAxisUnit,
} from '../types';
import { createDefaultSetup } from '../metrics/setupDefaults';
import { MAX_ARRAY_BYTES } from '../../waveforms/limits';
import {
  CHEBYSHEV_DB,
  CZT_POINTS,
  FFT_N,
  GAUSSIAN_SIGMA,
  KAISER_BETA,
  TUKEY_ALPHA,
  WELCH_OVERLAP,
  WELCH_SEGMENTS,
  type Limit,
} from '../../dsp/limits';

/** U1a: the tool's `localStorage` keys are `ys.fft.*`; the old `fft:presets` is read once and moved here (E38's checks). */
export const PRESET_STORAGE_KEY = 'ys.fft.presets.v1';
export const LEGACY_PRESET_STORAGE_KEY = 'fft:presets';
export const MAX_HASH_BYTES = 4096;

const ALLOWED_WINDOWS: ReadonlySet<string> = new Set<WindowKind>([
  'auto',
  'rectangular',
  'hann',
  'hamming',
  'blackman',
  'blackman-harris',
  'nuttall',
  'flattop',
  'kaiser',
  'chebyshev',
  'gaussian',
  'tukey',
  'bartlett',
  'welch',
]);

const ALLOWED_ESTIMATORS: ReadonlySet<string> = new Set<EstimatorKind>(['dft', 'welch', 'czt']);
const ALLOWED_YUNITS: ReadonlySet<string> = new Set<YAxisUnit>(['dBFS', 'dBV', 'dBm', 'asd', 'nsd']);
const ALLOWED_THEMES: ReadonlySet<string> = new Set<PlotThemeId>([
  'auto',
  'mpl-default',
  'mpl-grid',
  'mpl-dark',
]);

export const isWindowKind = (v: unknown): v is WindowKind => typeof v === 'string' && ALLOWED_WINDOWS.has(v);
export const isYAxisUnit = (v: unknown): v is YAxisUnit => typeof v === 'string' && ALLOWED_YUNITS.has(v);
export const isPlotTheme = (v: unknown): v is PlotThemeId => typeof v === 'string' && ALLOWED_THEMES.has(v);

export interface ShareableSettings {
  v: 1;
  setup: Partial<Setup>;
  yUnit?: YAxisUnit;
  /** D6: dBFS, dBV and dBm on the amplitude ('tone', the default) or the noise scale. */
  scale?: SpectrumScale;
  xScale?: 'linear' | 'log';
  plotTheme?: PlotThemeId;
}

/** The spectrum plot's scale when nothing says otherwise: a tone's peak bin reads its level (D6). */
export const DEFAULT_SPECTRUM_SCALE: SpectrumScale = 'tone';

/** A scale read from a link, a preset or an input: 'tone' or 'noise', anything else the default. */
export function sanitizeSpectrumScale(raw: unknown): SpectrumScale {
  return raw === 'noise' || raw === 'tone' ? raw : DEFAULT_SPECTRUM_SCALE;
}

export interface SavedUserPreset {
  id: string;
  name: string;
  savedAt: string;
  settings: ShareableSettings;
  /** E38: the stored fields that could not be used as they were (dropped, reset or limited), for the note on loading. */
  dropped?: string[];
}

const SI_PREFIX: Readonly<Record<string, number>> = {
  f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, μ: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, meg: 1e6, MEG: 1e6, G: 1e9, T: 1e12,
};
// Units a field may be typed with; longest first so "S/s" is cut before "s". Case-insensitive.
const SI_UNIT = /(samples?\/s|sa\/s|s\/s|sps|hz|ohms?|ω|Ω|s|v|w|a)$/i;

/**
 * D19: a number typed into a field, with an SI prefix, an exponent and a unit where they fit: "50M", "50e6",
 * "1.25 GS/s", "12.5k", "820 µs", "1 048 576", "0,5", "−3". Spaces (also thin and no-break) group digits; a comma
 * is the decimal mark when there is no point. Null when the text is not one number.
 */
export function parseSiNumber(text: string): number | null {
  let s = text.replace(/[\s\u00a0\u2009\u202f]/g, '').replace(/\u2212/g, '-');
  if (!s) return null;
  if (!s.includes('.') && /^[+-]?\d*,\d+(?:[eE]|[^\d,]|$)/.test(s) && (s.match(/,/g) ?? []).length === 1) s = s.replace(',', '.');
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(.*)$/.exec(s);
  if (!m) return null;
  let rest = m[2];
  // A lone unit letter that is also a prefix ("5m" is 5 milli, "5 s" is 5 seconds): the prefix wins only when it is
  // not the whole rest or when it is a prefix the unit list does not hold.
  if (rest && !(rest in SI_PREFIX)) rest = rest.replace(SI_UNIT, '');
  let scale = 1;
  if (rest) {
    const p = SI_PREFIX[rest];
    if (p === undefined) return null;
    scale = p;
  }
  const v = Number(m[1]) * scale;
  return Number.isFinite(v) ? v : null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Clamped to one of the limits the engine shares (lib/dsp/limits.ts, E39). */
function within(v: number, lim: Limit): number {
  return clamp(v, lim.min, lim.max);
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Validate and clamp untrusted settings JSON onto a clean default Setup. */
export function sanitizeSetup(raw: unknown, base: Setup = createDefaultSetup()): Setup {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...base };
  const obj = raw as Record<string, unknown>;
  const convRaw =
    obj.conventions && typeof obj.conventions === 'object' && !Array.isArray(obj.conventions)
      ? (obj.conventions as Record<string, unknown>)
      : {};
  const wpRaw =
    obj.windowParams && typeof obj.windowParams === 'object' && !Array.isArray(obj.windowParams)
      ? (obj.windowParams as Record<string, unknown>)
      : {};

  const fs = clamp(finiteOr(obj.fs, base.fs), 1e-6, 1e15);
  const start = Math.max(0, Math.floor(finiteOr(obj.start, base.start)));
  // Record length: Welch averages any length (the byte budget's rows, O1d-1); one FFT is cut to MAX_FFT_N in analyze.ts.
  const n = clamp(Math.floor(finiteOr(obj.n, base.n)), FFT_N.min, Math.floor(MAX_ARRAY_BYTES / 8));
  const window: WindowKind =
    typeof obj.window === 'string' && ALLOWED_WINDOWS.has(obj.window)
      ? (obj.window as WindowKind)
      : base.window;
  const estimator: EstimatorKind =
    typeof obj.estimator === 'string' && ALLOWED_ESTIMATORS.has(obj.estimator)
      ? (obj.estimator as EstimatorKind)
      : base.estimator;

  let band: [number, number] | null = base.band;
  if (obj.band === null) {
    band = null;
  } else if (
    Array.isArray(obj.band) &&
    obj.band.length === 2 &&
    typeof obj.band[0] === 'number' &&
    typeof obj.band[1] === 'number' &&
    Number.isFinite(obj.band[0]) &&
    Number.isFinite(obj.band[1]) &&
    obj.band[1] > obj.band[0]
  ) {
    band = [Math.max(0, obj.band[0]), obj.band[1]];
  }

  return {
    fs,
    start,
    n,
    window,
    windowParams: {
      kaiserBeta: within(finiteOr(wpRaw.kaiserBeta, base.windowParams.kaiserBeta), KAISER_BETA),
      chebyshevDb: within(finiteOr(wpRaw.chebyshevDb, base.windowParams.chebyshevDb), CHEBYSHEV_DB),
      gaussianSigma: within(finiteOr(wpRaw.gaussianSigma, base.windowParams.gaussianSigma), GAUSSIAN_SIGMA),
      tukeyAlpha: within(finiteOr(wpRaw.tukeyAlpha, base.windowParams.tukeyAlpha), TUKEY_ALPHA),
    },
    estimator,
    welchSegments: within(Math.floor(finiteOr(obj.welchSegments, base.welchSegments)), WELCH_SEGMENTS),
    welchOverlap: within(finiteOr(obj.welchOverlap, base.welchOverlap), WELCH_OVERLAP),
    welchDetrend:
      obj.welchDetrend === 'none' || obj.welchDetrend === 'mean' || obj.welchDetrend === 'linear'
        ? obj.welchDetrend
        : base.welchDetrend,
    cztF1: finiteOrNull(obj.cztF1),
    cztF2: finiteOrNull(obj.cztF2),
    cztPoints: within(Math.floor(finiteOr(obj.cztPoints, base.cztPoints)), CZT_POINTS),
    fullScale:
      obj.fullScale === null
        ? null
        : finiteOrNull(obj.fullScale) !== null && (obj.fullScale as number) > 0
          ? (obj.fullScale as number)
          : base.fullScale,
    bits:
      obj.bits === null
        ? null
        : finiteOrNull(obj.bits) !== null
          ? clamp(Math.round(obj.bits as number), 1, 32)
          : base.bits,
    f0Hint: finiteOrNull(obj.f0Hint),
    band,
    inputGain: clamp(finiteOr(obj.inputGain, base.inputGain), 1e-9, 1e9),
    powerWatts:
      obj.powerWatts === null
        ? null
        : finiteOrNull(obj.powerWatts) !== null && (obj.powerWatts as number) > 0
          ? (obj.powerWatts as number)
          : base.powerWatts,
    interleaveChannels: clamp(
      Math.floor(finiteOr(obj.interleaveChannels, base.interleaveChannels)),
      1,
      64,
    ),
    twoToneMode: typeof obj.twoToneMode === 'boolean' ? obj.twoToneMode : base.twoToneMode,
    resampleMethod:
      obj.resampleMethod === 'linear' || obj.resampleMethod === 'cubic'
        ? obj.resampleMethod
        : base.resampleMethod,
    resampleFs:
      obj.resampleFs === null
        ? null
        : finiteOrNull(obj.resampleFs) !== null && (obj.resampleFs as number) > 0
          ? (obj.resampleFs as number)
          : base.resampleFs,
    conventions: {
      harmonicsCount: clamp(
        Math.floor(finiteOr(convRaw.harmonicsCount, base.conventions.harmonicsCount)),
        2,
        50,
      ),
      snrExcludesHarmonics:
        typeof convRaw.snrExcludesHarmonics === 'boolean'
          ? convRaw.snrExcludesHarmonics
          : base.conventions.snrExcludesHarmonics,
      thdNegativeDb:
        typeof convRaw.thdNegativeDb === 'boolean'
          ? convRaw.thdNegativeDb
          : base.conventions.thdNegativeDb,
      enobFsCorrection:
        typeof convRaw.enobFsCorrection === 'boolean'
          ? convRaw.enobFsCorrection
          : base.conventions.enobFsCorrection,
      noiseBinCompensation:
        typeof convRaw.noiseBinCompensation === 'boolean'
          ? convRaw.noiseBinCompensation
          : base.conventions.noiseBinCompensation,
      coherenceTol: clamp(
        finiteOr(convRaw.coherenceTol, base.conventions.coherenceTol),
        1e-9,
        0.1,
      ),
      refImpedanceOhm: clamp(
        finiteOr(convRaw.refImpedanceOhm, base.conventions.refImpedanceOhm),
        1,
        1e6,
      ),
      dcBinsOverride:
        convRaw.dcBinsOverride === null
          ? null
          : finiteOrNull(convRaw.dcBinsOverride) !== null
            ? clamp(Math.floor(convRaw.dcBinsOverride as number), 1, 50)
            : base.conventions.dcBinsOverride,
      signalBinsOverride:
        convRaw.signalBinsOverride === null
          ? null
          : finiteOrNull(convRaw.signalBinsOverride) !== null
            ? clamp(Math.floor(convRaw.signalBinsOverride as number), 1, 50)
            : base.conventions.signalBinsOverride,
    },
  };
}

export function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  // btoa and atob are in every browser and in Node 16 on; naming Node's Buffer here made the bundler ship its polyfill (P2).
  const b64 = btoa(bin);
  return b64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}

export function fromBase64Url(b64url: string): string {
  const b64 = b64url.replaceAll('-', '+').replaceAll('_', '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const full = b64 + pad;
  const bin = atob(full);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** JSON from a link or a stored record, with the prototype keys dropped while parsing. Throws on malformed text. */
export function parseGuardedJson(text: string): unknown {
  return JSON.parse(text, (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v));
}

/**
 * U1a: a whole stored setup through `sanitizeSetup`, naming in `problems` every field that was unknown, reset or
 * limited ("setup.window", "setup.conventions.harmonicsCount"). The result is a full setup.
 */
export function checkSetup(raw: unknown, problems: string[] = [], base: Setup = createDefaultSetup()): Setup {
  const clean = sanitizeSetup(raw, base);
  if (raw === undefined) return clean;
  if (!isRecord(raw)) {
    problems.push('setup');
    return clean;
  }
  const cv = clean as unknown as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    const rv = raw[key];
    if (!(key in cv)) problems.push(`setup.${key}`);
    else if ((key === 'conventions' || key === 'windowParams') && isRecord(rv) && isRecord(cv[key])) {
      const sub = cv[key] as Record<string, unknown>;
      for (const k of Object.keys(rv)) if (!(k in sub) || !sameValue(rv[k], sub[k])) problems.push(`setup.${key}.${k}`);
    } else if (!sameValue(rv, cv[key])) problems.push(`setup.${key}`);
  }
  return clean;
}

/** Encode settings-only payload into `#s=<base64url>` (guaranteed <= 4 KiB). */
export function encodeSettingsHash(settings: ShareableSettings): string {
  const json = JSON.stringify({
    v: 1,
    setup: settings.setup,
    yUnit: settings.yUnit,
    scale: settings.scale,
    xScale: settings.xScale,
    plotTheme: settings.plotTheme,
  });
  const encoded = toBase64Url(json);
  if (encoded.length > MAX_HASH_BYTES) {
    throw new Error('Serialized settings exceed 4 KiB URL hash limit.');
  }
  return `#s=${encoded}`;
}

/** Decode and strictly validate `#s=<base64url>` hash. Never throws on malformed input. */
export function decodeSettingsHash(hash: string): ShareableSettings | null {
  if (!hash) return null;
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  const match = trimmed.match(/(?:^|&)s=([A-Za-z0-9_-]+)/);
  if (!match) return null;
  const token = match[1];
  if (token.length === 0 || token.length > MAX_HASH_BYTES) return null;
  try {
    const jsonStr = fromBase64Url(token);
    if (jsonStr.length > MAX_HASH_BYTES * 2) return null;
    // Strip prototype-pollution keys during parse
    const parsed = parseGuardedJson(jsonStr) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return null;
    const setup = sanitizeSetup(parsed.setup);
    const yUnit: YAxisUnit | undefined = isYAxisUnit(parsed.yUnit) ? parsed.yUnit : undefined;
    const xScale: 'linear' | 'log' | undefined =
      parsed.xScale === 'linear' || parsed.xScale === 'log' ? parsed.xScale : undefined;
    const plotTheme: PlotThemeId | undefined = isPlotTheme(parsed.plotTheme) ? parsed.plotTheme : undefined;
    const scale = parsed.scale === undefined ? undefined : sanitizeSpectrumScale(parsed.scale);
    return { v: 1, setup, yUnit, scale, xScale, plotTheme };
  } catch {
    return null;
  }
}

/** Parse optional `?fs=&f0=&n=` bridge parameters from /simsetup/main. */
export function parseSimSetupQuery(search: string): {
  fs: number | null;
  f0: number | null;
  n: number | null;
} {
  const params = new URLSearchParams(search);
  const parsePos = (key: string) => {
    const raw = params.get(key);
    if (!raw) return null;
    const v = Number(raw);
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  return {
    fs: parsePos('fs'),
    f0: parsePos('f0'),
    n: parsePos('n'),
  };
}

/** Build `/simsetup/main?fs=...&f0=...&n=...` bridge URL from active FFT setup. */
export function buildSimSetupHref(fs: number, f0: number | null, n: number): string {
  const params = new URLSearchParams();
  if (Number.isFinite(fs) && fs > 0) params.set('fs', String(fs));
  if (f0 !== null && Number.isFinite(f0) && f0 > 0) params.set('f0', String(Number(f0.toPrecision(8))));
  if (Number.isFinite(n) && n >= 16) params.set('n', String(Math.round(n)));
  return `/simsetup/main?${params.toString()}`;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * E38: a stored setup through the same checks as the `#s=` link (sanitizeSetup and the plot allow-lists). Only the
 * fields the preset holds are kept, so loading it changes those; every field that was unknown, reset or limited is
 * named in `dropped` ("window", "conventions.harmonicsCount", "yUnit").
 */
export function sanitizePreset(raw: unknown): SavedUserPreset | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string' || !isRecord(raw.settings)) return null;
  const st = raw.settings;
  const rawSetup = isRecord(st.setup) ? st.setup : {};
  const clean = sanitizeSetup(rawSetup) as unknown as Record<string, unknown>;
  const setup: Record<string, unknown> = {};
  const dropped: string[] = [];
  for (const key of Object.keys(rawSetup)) {
    if (!(key in clean)) {
      dropped.push(key);
      continue;
    }
    setup[key] = clean[key];
    const rv = rawSetup[key];
    if ((key === 'conventions' || key === 'windowParams') && isRecord(rv) && isRecord(clean[key])) {
      const cv = clean[key] as Record<string, unknown>;
      for (const sub of Object.keys(rv)) if (!(sub in cv) || !sameValue(rv[sub], cv[sub])) dropped.push(`${key}.${sub}`);
    } else if (!sameValue(rv, clean[key])) {
      dropped.push(key);
    }
  }
  const pick = <T,>(name: string, ok: (v: unknown) => v is T): T | undefined => {
    if (st[name] === undefined) return undefined;
    if (ok(st[name])) return st[name] as T;
    dropped.push(name);
    return undefined;
  };
  const yUnit = pick<YAxisUnit>('yUnit', (v): v is YAxisUnit => typeof v === 'string' && ALLOWED_YUNITS.has(v));
  const scale = pick<SpectrumScale>('scale', (v): v is SpectrumScale => v === 'tone' || v === 'noise');
  const xScale = pick<'linear' | 'log'>('xScale', (v): v is 'linear' | 'log' => v === 'linear' || v === 'log');
  const plotTheme = pick<PlotThemeId>('plotTheme', (v): v is PlotThemeId => typeof v === 'string' && ALLOWED_THEMES.has(v));
  const settings: ShareableSettings = { v: 1, setup: setup as Partial<Setup> };
  if (yUnit) settings.yUnit = yUnit;
  if (scale) settings.scale = scale;
  if (xScale) settings.xScale = xScale;
  if (plotTheme) settings.plotTheme = plotTheme;
  const out: SavedUserPreset = {
    id: raw.id.slice(0, 64),
    name: raw.name.slice(0, 48),
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt.slice(0, 32) : '',
    settings,
  };
  if (dropped.length) out.dropped = dropped;
  return out;
}

function readPresetList(raw: string | null): SavedUserPreset[] {
  if (!raw || raw.length > 1 << 20) return [];
  try {
    const parsed = parseGuardedJson(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SavedUserPreset[] = [];
    for (const p of parsed) {
      const clean = sanitizePreset(p);
      if (clean) out.push(clean);
      if (out.length === 20) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** The part of `Storage` the tool uses (`removeItem` is optional so a test's fake may leave it out). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/**
 * U1a (E38): the old `fft:presets` read once through `sanitizePreset` and moved to `ys.fft.presets.v1` (when that is
 * still empty), then removed. Returns how many presets were moved.
 */
export function migrateLegacyPresets(storage: KeyValueStorage): number {
  try {
    const old = storage.getItem(LEGACY_PRESET_STORAGE_KEY);
    if (old === null) return 0;
    let moved = 0;
    if (storage.getItem(PRESET_STORAGE_KEY) === null) {
      const list = readPresetList(old).map((e) => ({ id: e.id, name: e.name, savedAt: e.savedAt, settings: e.settings }));
      storage.setItem(PRESET_STORAGE_KEY, JSON.stringify(list));
      moved = list.length;
    }
    storage.removeItem?.(LEGACY_PRESET_STORAGE_KEY);
    return moved;
  } catch {
    return 0;
  }
}

export function loadSavedPresets(): SavedUserPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    migrateLegacyPresets(window.localStorage);
    return readPresetList(window.localStorage.getItem(PRESET_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveUserPreset(name: string, settings: ShareableSettings): SavedUserPreset[] {
  const existing = loadSavedPresets();
  const cleanName = name.trim().slice(0, 48) || 'Saved setup';
  const entry: SavedUserPreset = {
    id: `u-${Date.now().toString(36)}`,
    name: cleanName,
    savedAt: new Date().toISOString().slice(0, 10),
    settings,
  };
  // Stored as they were checked; the note on what was dropped belongs to the load it was found on.
  const next = [entry, ...existing.filter((e) => e.name !== cleanName).map((e) => ({ id: e.id, name: e.name, savedAt: e.savedAt, settings: e.settings }))].slice(0, 20);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota / private browsing errors
    }
  }
  return next;
}

export function deleteUserPreset(id: string): SavedUserPreset[] {
  const next = loadSavedPresets().filter((e) => e.id !== id);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}
