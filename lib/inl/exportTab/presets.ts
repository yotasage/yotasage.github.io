/**
 * E1 (D85): the Export tab's look presets. Each sets the page (the plotter's `ExportSetup`, lib/plotter/exportPresets.ts,
 * imported unchanged) and the look fields together (notes-E0.md §4):
 * - `publication`: a journal page (the current one when it is a journal's, else IEEE one column), grid off, small
 *   markers, a box frame, ticks in.
 * - `greyscale` (Print in greyscale): Publication with the greyscale palette (greys, dashes and markers).
 * - `slides` (Slides 16:9): the slide page (lines 2.25 pt), larger markers, the major grid.
 * - `poster`: a Custom page of 250 × 160 mm, text 24 pt, lines 3 pt, 300 dpi; larger markers, the major grid.
 * - `screen` (As on screen): the Default page and every look field `auto`, the one-click look of today.
 * A later edit makes the choice Custom (`chosenLook`), as the plotter's `editSetup` does for pages; saved presets
 * (doc.ts `savePreset`, at most 32) are matched the same way. Part of the tab's shell (D95).
 */
import { EXPORT_PRESETS, isPresetValues, presetSetup, type ExportPresetId, type ExportSetup } from '../../plotter/exportPresets';
import type { ExportLook, LookChoice, LookFields, SavedPreset } from './doc';

export type LookPresetId = 'publication' | 'greyscale' | 'slides' | 'poster' | 'screen';
export const LOOK_PRESET_IDS: readonly LookPresetId[] = ['publication', 'greyscale', 'slides', 'poster', 'screen'];
export const isLookPresetId = (v: unknown): v is LookPresetId => typeof v === 'string' && (LOOK_PRESET_IDS as readonly string[]).includes(v);

/** The page presets a Publication look keeps (a journal's or a thesis' page). */
export const JOURNAL_PAGES: readonly ExportPresetId[] = EXPORT_PRESETS.map((p) => p.id).filter((id) => id !== 'screen' && id !== 'slide-16x9');

const mm = (v: number): number => (v * 72) / 25.4;

/** The poster's page: Custom, 250 × 160 mm, text 24 pt, lines 3 pt, 300 dpi. */
export const POSTER_SETUP: ExportSetup = Object.freeze({ preset: 'custom', widthPt: mm(250), heightPt: mm(160), textPt: 24, lineWidthPt: 3, pubFont: '', dpi: 300, unit: 'mm' });

const LEGEND_AUTO = Object.freeze({ place: 'auto' as const, columns: 1, frame: true });

const FIELDS: Readonly<Record<LookPresetId, LookFields>> = Object.freeze({
  publication: { palette: 'analyser', grid: 'none', frame: 'box', ticks: 'in', markerScale: 0.75, legend: LEGEND_AUTO, background: 'white' },
  greyscale: { palette: 'grey', grid: 'none', frame: 'box', ticks: 'in', markerScale: 0.75, legend: LEGEND_AUTO, background: 'white' },
  slides: { palette: 'analyser', grid: 'major', frame: 'box', ticks: 'out', markerScale: 1.5, legend: LEGEND_AUTO, background: 'white' },
  poster: { palette: 'analyser', grid: 'major', frame: 'box', ticks: 'out', markerScale: 2, legend: LEGEND_AUTO, background: 'white' },
  screen: { palette: 'analyser', grid: 'auto', frame: 'auto', ticks: 'auto', markerScale: 1, legend: LEGEND_AUTO, background: 'white' },
});

/** The look fields of preset `id`. */
export const lookPresetFields = (id: LookPresetId): LookFields => FIELDS[id];

const isJournal = (s: ExportSetup): boolean => (JOURNAL_PAGES as readonly string[]).includes(s.preset) && isPresetValues(s, s.preset);

/** The page of preset `id`, given the page now (`current`, which Publication and Print in greyscale keep when it is a journal's). */
export function lookPresetSetup(id: LookPresetId, current?: ExportSetup): ExportSetup {
  switch (id) {
    case 'publication':
    case 'greyscale':
      return current && isJournal(current) ? presetSetup(current.preset) : presetSetup('ieee-single');
    case 'slides':
      return presetSetup('slide-16x9');
    case 'poster':
      return { ...POSTER_SETUP };
    case 'screen':
      return presetSetup('screen');
  }
}

/** Preset `id`'s whole look (choice included), from the page now. */
export function lookPresetLook(id: LookPresetId, current?: ExportSetup): Omit<ExportLook, 'choice'> & { choice: LookChoice } {
  return { ...FIELDS[id], setup: lookPresetSetup(id, current), choice: id };
}

const sameFields = (a: LookFields, b: LookFields): boolean =>
  a.palette === b.palette && a.grid === b.grid && a.frame === b.frame && a.ticks === b.ticks && a.markerScale === b.markerScale && a.background === b.background &&
  a.legend.columns === b.legend.columns && a.legend.frame === b.legend.frame && JSON.stringify(a.legend.place) === JSON.stringify(b.legend.place);

/** Page values equal (the unit, a visitor's own choice, does not count; as `isPresetValues`). */
export const sameSetup = (a: ExportSetup, b: ExportSetup): boolean =>
  a.preset === b.preset && a.widthPt === b.widthPt && a.heightPt === b.heightPt && a.textPt === b.textPt && a.lineWidthPt === b.lineWidthPt && a.pubFont === b.pubFont && a.dpi === b.dpi;

/** True when `look` has the values of look preset `id`. */
export function matchesLookPreset(look: LookFields & { setup: ExportSetup }, id: LookPresetId): boolean {
  if (!sameFields(look, FIELDS[id])) return false;
  if (id === 'publication' || id === 'greyscale') return isJournal(look.setup);
  return sameSetup(look.setup, lookPresetSetup(id));
}

export const matchesSaved = (look: LookFields & { setup: ExportSetup }, p: SavedPreset): boolean => sameFields(look, p) && sameSetup(look.setup, p.setup);

/** The choice `look` shows: `prev` while the look still has its values, else the first preset (built-in, then saved)
 *  it equals, else `custom`. */
export function chosenLook(look: LookFields & { setup: ExportSetup }, presets: readonly SavedPreset[], prev?: LookChoice): LookChoice {
  if (prev && prev !== 'custom') {
    if (isLookPresetId(prev)) {
      if (matchesLookPreset(look, prev)) return prev;
    } else {
      const p = presets.find((q) => `saved:${q.id}` === prev);
      if (p && matchesSaved(look, p)) return prev;
    }
  }
  for (const id of LOOK_PRESET_IDS) if (matchesLookPreset(look, id)) return id;
  for (const p of presets) if (matchesSaved(look, p)) return `saved:${p.id}`;
  return 'custom';
}
