/**
 * Step T1a (docs/inl-dnl/notes-T0.md §2 and §4, D66, D70): the registry of the theory's twenty (K20b: twenty-one) figures and their
 * numbering. `THEORY_FIGS` holds, per figure, its topic (components/Inl/theoryTopics.ts), its rank (the build order,
 * most helpful first), the block it follows (a paragraph's word key, `+eq` for the display equations after it, or
 * `fig:<id>` for right after another figure), whether it has a slider, its panels and the step that draws it. The page
 * places a block `{ fig: id }` in Theory.tsx's BLOCKS; `figNumbers` numbers the figures in reading order, so moving
 * one renumbers the rest. Paragraphs refer to a figure by `{fig:<id>}` (`FIG_REF`).
 */

export type FigTopic = 'lines' | 'pooling' | 'runs' | 'bits' | 'allan' | 'adc' | 'fullscale';

/** T1b: the module of lib/inl/theory/ that holds a figure's data; it exports `<id>Fig` (and, for a slider, its
 *  positions), so the page can load each module as a lazy chunk of its own. */
export type FigModule = 'linesFig' | 'poolFig' | 'bitsFig' | 'noiseFig' | 'adcFig' | 'fullscaleFig' | 'driftFig';

export interface TheoryFig {
  id: string;
  topic: FigTopic;
  /** Build order (1 = most helpful), notes-T0.md §2. */
  rank: number;
  /** The figure's number in the plan's reading order (what `figNumbers` gives with every figure placed). */
  no: number;
  after: string;
  interactive: boolean;
  /** Panels side by side (stacked on a phone). */
  panels: number;
  /** The step that draws it, and the one that writes its data (K20b: the drift model's figure, both). */
  page: 'T2' | 'T3' | 'T4' | 'T5' | 'K20b';
  data: 'T1a' | 'T1b' | 'K20b';
  /** The module with the data function `<id>Fig`. */
  mod: FigModule;
}

const MODULE_OF: Readonly<Record<FigTopic, FigModule>> = { lines: 'linesFig', pooling: 'poolFig', runs: 'poolFig', bits: 'bitsFig', allan: 'noiseFig', adc: 'adcFig', fullscale: 'fullscaleFig' };

const F = (id: string, topic: FigTopic, rank: number, no: number, after: string, panels: number, interactive = false, mod: FigModule = MODULE_OF[topic]): TheoryFig => ({
  id, topic, rank, no, after, interactive, panels,
  page: rank <= 3 ? 'T2' : rank <= 8 ? 'T3' : rank <= 14 ? 'T4' : rank <= 20 ? 'T5' : 'K20b',
  data: rank <= 10 ? 'T1a' : rank <= 20 ? 'T1b' : 'K20b',
  mod,
});

/** The twenty-one figures in reading order. K20b (BL475): `drift` (topic 3, after runs.p3's equation) in a module and
 *  lazy group of its own (`driftFig`), as it runs the analyser's drift engine. */
export const THEORY_FIGS: readonly TheoryFig[] = Object.freeze([
  F('dacAdc', 'lines', 18, 1, 'lines.p1', 2),
  F('anatomy', 'lines', 1, 2, 'lines.p3+eq', 1),
  F('lines', 'lines', 2, 3, 'fig:anatomy', 2),
  F('sum', 'lines', 3, 4, 'lines.p4+eq', 1, true),
  F('offsetGain', 'lines', 8, 5, 'lines.p5', 1),
  F('nonMono', 'lines', 14, 6, 'lines.p6', 2),
  F('visits', 'pooling', 4, 7, 'pooling.p1', 2),
  F('blocks', 'pooling', 17, 8, 'pooling.p3+eq', 1),
  F('runTerm', 'pooling', 10, 9, 'pooling.p4', 1),
  F('normalise', 'runs', 15, 10, 'runs.p2', 2),
  F('drift', 'runs', 21, 11, 'runs.p3+eq', 2, false, 'driftFig'),
  F('topBit', 'runs', 13, 12, 'runs.p4', 2),
  F('weights', 'bits', 9, 13, 'bits.p1+eq', 1),
  F('carry', 'bits', 6, 14, 'bits.p2+eq', 1),
  F('allan', 'allan', 7, 15, 'allan.p2+eq', 2),
  F('resolution', 'allan', 20, 16, 'allan.p4', 1),
  F('ramp', 'adc', 5, 17, 'adc.p2+eq', 2, true),
  F('sine', 'adc', 11, 18, 'adc.p3+eq', 2),
  F('stepped', 'adc', 12, 19, 'adc.p6', 1),
  F('bit0', 'fullscale', 19, 20, 'fullscale.p2', 1),
  F('lsbDef', 'fullscale', 16, 21, 'fullscale.p5+eq', 2),
]);

export const FIG_BY_ID: ReadonlyMap<string, TheoryFig> = new Map(THEORY_FIGS.map((f) => [f.id, f]));

/** The DOM id of a figure (never `inl-theory-…`, D70). */
export const figDomId = (id: string): string => `inl-fig-${id}`;

/** A reference to a figure in a paragraph's words. */
export const FIG_REF = /\{fig:([A-Za-z0-9]+)\}/g;

/** The figure ids a text refers to, in order. */
export function figRefIds(words: string): string[] {
  const out: string[] = [];
  for (const m of words.matchAll(FIG_REF)) out.push(m[1]);
  return out;
}

/** Figure numbers in reading order: every block (nested arrays are walked in order, e.g. the topics' block lists) that
 *  has a `fig` naming a registered figure counts once, at its first place. */
export function figNumbers(blocks: Iterable<unknown>): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (xs: Iterable<unknown>) => {
    for (const b of xs) {
      if (Array.isArray(b)) walk(b);
      else if (b && typeof b === 'object') {
        const id = (b as { fig?: unknown }).fig;
        if (typeof id === 'string' && FIG_BY_ID.has(id) && !out.has(id)) out.set(id, out.size + 1);
      }
    }
  };
  walk(blocks);
  return out;
}
