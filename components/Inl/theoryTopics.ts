/**
 * L14a: the theory's topics (components/Inl/Theory.tsx) and which topic each short line on the page links to: the
 * summary tiles (ResultTiles.tsx), the ADC box's tiles (AdcBox.tsx) and the hints (HintList.tsx). A link is a plain
 * `#inl-theory-<topic>` anchor; P3 (D49): useTheoryTab.ts opens the Theory tab at the topic when one is followed.
 */
import type { HintKey } from '../../lib/inl/hints';

export const THEORY_TOPICS = ['lines', 'pooling', 'runs', 'bits', 'allan', 'adc', 'fullscale'] as const;
export type TheoryTopic = (typeof THEORY_TOPICS)[number];

/** The keys of references.bib the theory cites; pages/inl-dnl/main.tsx hands only these to the page. */
export const THEORY_REFS = ['IEEE1241v2010', 'IEEE1658', 'TISLAA013', 'Doernberg1984', 'Zieba2010'] as const;

export const THEORY_ID = 'inl-theory';
export const theoryId = (topic: TheoryTopic): string => `${THEORY_ID}-${topic}`;
export const theoryHref = (topic: TheoryTopic): string => `#${theoryId(topic)}`;

/** Summary tiles (ResultTiles.tsx `Tile.k`); offset and gain against an assumed line go to the full-scale topic. */
const TILE_TOPIC: Record<string, TheoryTopic> = {
  lsb: 'lines',
  zero: 'lines',
  offset: 'lines',
  gain: 'lines',
  dnl: 'lines',
  inl: 'lines',
  rms: 'lines',
  mono: 'lines',
  limits: 'lines',
  resolution: 'allan',
  runs: 'runs',
  readings: 'pooling',
  levels: 'pooling',
};

export function tileTopic(k: string, assumed: boolean): TheoryTopic | null {
  if (assumed && (k === 'offset' || k === 'gain')) return 'fullscale';
  return TILE_TOPIC[k] ?? null;
}

/** Every tile of the ADC box is about the ADC tests. */
export const adcTileTopic = (): TheoryTopic => 'adc';

const HINT_TOPIC: Record<HintKey, TheoryTopic> = {
  carryLargest: 'bits',
  bitMoved: 'bits',
  bitWeightsExplain: 'bits',
  bitWeightsPoor: 'bits',
  noiseGrows: 'allan',
  noiseFlat: 'allan',
  effectiveResolution: 'allan',
  inlBow: 'lines',
  inlS: 'lines',
  inlLocal: 'lines',
  averagingFloor: 'allan',
  averagingHelps: 'allan',
  slowNoise: 'pooling',
};

export const hintTopic = (key: HintKey): TheoryTopic => HINT_TOPIC[key];

/** K20 (BL421): each figure of the Results rail has a paragraph of its own at the end of its topic (what it is, its
 *  formula, how to read it), `#inl-theory-<topic>-<part>`; the rail's "i" links there, its label to the topic. */
export const THEORY_PARTS: Record<TheoryTopic, readonly string[]> = {
  lines: ['lsb', 'zero', 'offset', 'gain', 'dnl', 'inl', 'rms', 'mono', 'limits', 'missing', 'pick', 'cm'],
  pooling: ['readings', 'levels'],
  runs: ['runs'],
  bits: [],
  allan: ['resolution'],
  adc: ['input', 'dnl', 'inl', 'missing', 'sine', 'overdrive', 'range', 'lsb', 'rms', 'beta', 'samples', 'gain', 'offset', 'hysteresis', 'fit', 'pick'],
  fullscale: ['assumed'],
};
export interface TheoryPart {
  topic: TheoryTopic;
  part: string;
}
export const partId = (p: TheoryPart): string => `${theoryId(p.topic)}-${p.part}`;
export const partHref = (p: TheoryPart): string => `#${partId(p)}`;

/** A summary tile's own paragraph (offset and gain against an assumed line: the full-scale topic's), or null. */
export function tilePart(k: string, assumed: boolean): TheoryPart | null {
  if (assumed && (k === 'offset' || k === 'gain')) return { topic: 'fullscale', part: 'assumed' };
  if (k === 'cm') return { topic: 'lines', part: 'cm' };
  const topic = TILE_TOPIC[k] ?? (k === 'missing' || k === 'pick' ? 'lines' : null);
  return topic && THEORY_PARTS[topic].includes(k) ? { topic, part: k } : null;
}

const ADC_PART: Record<string, string> = { 'max-dnl': 'dnl', 'max-inl': 'inl', amplitude: 'sine', 'sine-offset': 'sine', offset: 'sine', steps: 'range' };
/** An ADC tile's own paragraph (every one is in the ADC topic). */
export function adcTilePart(k: string, error = false): TheoryPart | null {
  // K23: `offset` is the offset error against the typed range, or the sine's own offset where the log has no error.
  if (k === 'offset' && error) return { topic: 'adc', part: 'offset' };
  if (k === 'limits') return { topic: 'lines', part: 'limits' };
  const part = ADC_PART[k] ?? k;
  return THEORY_PARTS.adc.includes(part) ? { topic: 'adc', part } : null;
}
