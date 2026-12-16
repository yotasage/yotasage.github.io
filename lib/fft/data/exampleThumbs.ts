// X1a: the built-in examples' thumbnails for the start screen, precomputed as data so the start screen needs neither
// the generators (lib/fft/data/presets.ts) nor an analysis to draw them. Each is `spectrumThumb` (lib/fft/recentThumb.ts)
// of the example's spectrum with its own default setup (generator → `metaOf` → `analyzeDataset` with
// `defaultSignalFor` and `defaultSetupFor`), base64. exampleThumbs.test.ts recomputes every one and fails when a
// preset, the analysis or the thumbnail changed; regenerate with
//   FFT_THUMBS=print node scripts/run-unit-tests.mjs lib/fft/data/exampleThumbs.test.ts
// and paste the printed table here.

import type { BuiltinPresetId } from './presets';

export const EXAMPLE_THUMBS: Readonly<Record<BuiltinPresetId, string>> = {
  'adc-12bit':
    'AwoDAgUIAwUKBAcGBAAKBwsgBQQOBgQJBQoEAQMFBwcDBQsAAwUAAQoECAMABQIKBAAGAAMH/wUIBQMQBgUEBgUEAgQGBAwHBAAAAwUFCQkGAAgABQUKBgUGBDwCAwUEAwUNBAIHDAMICAIDAzMHAAAHBgMCBAAAAAQAAAkHAgU=',
  'non-coherent':
    'BwkIDQgGAAoHBAUDBQAJCwcCAQAABAcEBQsH/wkECAsICAYHBAQAAgAECwcHBQcABwQJBgoDYQQCCAEGBAwDBgEBEgcKAwcKCwAPAgcEAAAGZWsABgYIBQUFBgQMBwEGBAoJBQACAA0AAgYKBQ0JBwQACAYFBAIGCgcACQgAAAc=',
  'variable-step':
    'DgcHCBMOC+j/BQYPCwoFLGQHDAkJAwETbwAGCw4ODQwHBwYJDwUHDwYCDQoNCw8PAwoIDQ8OBAwPDwAEBQgFBgUEDAAJCQ4MDBUGBw8ADwwACAkIBw8DAw4JAgoGAQEGAAoGAQYHAA0GBQQFDQ0IAQcABQMKABAAAAYCAAEAAAo=',
  'delta-sigma':
    '/wAAAAAAAAAAAAAAAAARFiAXHyc4MzM5O0FOSUpKS1FWT2JcUl1jWl5valpsZWNbXWBaaWdjXmxdZV1iZnSMscLNxrppr8CrmL2ho7p5upespamop66iuJ6zmaK4nKm0n6yuqae4oZGdvKGgmrG0nJqjqbi2pJyTlJWcjqyclJk=',
  'two-tone':
    'YVsIBgYCAhAAAAQDBAcHBAQCAwEDBAUIAgUFZP8B/2MBAgUABAQBBAMDAQUDBAcFAAIBAgAHBQEATlsITgEFBAMBBgICBQQBBQkDAQcFAAAEAwUFBwJPZABkTwMDAQQDAAAAAgICBgAHAAUFAAUJBQcCAwUCBgMABAECAgQDBgU=',
  'interleaved-4ch':
    'aAgDAAgGAAMGAgAFAQEFCAIABP8ABAEHAAgFBgEBAQUCAwEDAwEDAwUCAAdvBQcBAAECAQcHCgUHBAMDAgYHAXUJBwYDAwcCBQIJAQcDCgEBBAFuCAIBBQAEBgUABAACAQAGBgUEAwQKAwUAfQIBAAUBAwUBAwMDAgQAAAAAA34=',
};

/** An example's thumbnail as bytes (empty when there is none). */
export function exampleThumb(id: BuiltinPresetId): Uint8Array {
  const s = atob(EXAMPLE_THUMBS[id] ?? '');
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
