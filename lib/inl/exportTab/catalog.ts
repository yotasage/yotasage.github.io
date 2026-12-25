/**
 * E1 (D83, notes-E0.md §2): what the Export tab can make, as data. Each chart kind and each data or document item
 * names the source types it comes from and what it needs; `kindsFor(facts)` lists every kind of a source's type,
 * each available or disabled with a reason key (`inl.exp.why.<need>`, never hidden: D57), from a small `SourceFacts`
 * the provider fills from the session. The ids are the page's own chart kinds (chartLink.ts' `ChartTargetKind`) plus
 * `sweep`, `settling` and the data items. Part of the tab's shell (D95): it names kinds but imports none of them.
 */
import type { OptionValue, SourceKind } from './doc';

/** What a source has, as far as the catalogue's rules need. */
export interface SourceFacts {
  kind: SourceKind;
  /** The differential pair (the source `pair`). */
  pair: boolean;
  /** Codes with a level. */
  codes: number;
  /** Runs with their own results (per-run linearity). */
  runs: number;
  /** Sources the session has (the Logs comparison draws them all). */
  sources: number;
  /** A drift model was fitted. */
  driftModel: boolean;
  /** An auxiliary fit has points. */
  auxiliary: boolean;
  /** Bit weights were found. */
  bits: boolean;
  /** Allan curves were computed. */
  allan: boolean;
  /** An ADC log's test: `histogram`, `stepped`, or null without a result. */
  adcMode: 'histogram' | 'stepped' | null;
  /** The Sweep's lanes. */
  lanes: number;
  /** The settling chart's steps. */
  steps: number;
}

/** Facts with nothing: the base the provider fills. */
export const NO_FACTS: Omit<SourceFacts, 'kind'> = Object.freeze({ pair: false, codes: 0, runs: 0, sources: 0, driftModel: false, auxiliary: false, bits: false, allan: false, adcMode: null, lanes: 0, steps: 0 });

export type Need = 'codes' | 'codes2' | 'runs' | 'sources' | 'pair' | 'drift' | 'aux' | 'bits' | 'allan' | 'adc' | 'adcHist' | 'adcSteps' | 'lanes' | 'steps';

export type CatalogGroup = 'results' | 'compare' | 'arch' | 'drift' | 'adc' | 'sweep' | 'settling' | 'theory' | 'data';

/** Which formats an item is written in: every figure format, the drawn ones only (none now: K19c's theory figures got
 *  their Python and TikZ in K26b; the settling chart has had its own since K18b, BL489), the drawn ones with Python and
 *  TikZ of the drawn shapes but no CSV (K26b, BL896: the theory's figures, theoryCode.ts), or a data or document item's
 *  own file. */
export type FormatFamily = 'figure' | 'drawn' | 'shapes' | 'file';

export interface OptionSpec {
  key: string;
  /** A choice of values, or a free number or text. */
  type: 'choice' | 'number' | 'text';
  values?: readonly string[];
  default: OptionValue;
}

export interface CatalogKind {
  kind: string;
  group: CatalogGroup;
  sources: readonly SourceKind[];
  /** Only for the pair (the DAC logs leave it out). */
  pairOnly?: boolean;
  /** A one-code chart: the figure picks its own code (◀ ▶, typed, Largest spread). */
  oneCode?: boolean;
  needs: readonly Need[];
  formats: FormatFamily;
  /** The file's extension for a data or document item. */
  ext?: string;
  /** K19a (BL488): several charts in one figure (stack.ts); the session script draws its charts on their own. */
  composed?: boolean;
  /** Options of the kind (on the pair, every figure kind also gets `PAIR_LAYOUT`). */
  options?: readonly OptionSpec[];
}

/** The pair's charts: overlaid, side by side or stacked, chosen per figure. */
export const PAIR_LAYOUT: OptionSpec = Object.freeze({ key: 'layout', type: 'choice', values: Object.freeze(['overlay', 'side', 'stacked']), default: 'overlay' });

const onOff = (key: string, on = false): OptionSpec => ({ key, type: 'choice', values: ['on', 'off'], default: on ? 'on' : 'off' });
/** K27b (BL899): a comparison figure's ±0.5 and ±1 LSB guides and the typed INL limit (inputs/guides.ts), off by
 *  default (Add the chart shown copies the Analyser's). */
const GUIDES: readonly OptionSpec[] = ['half', 'one', 'limit'].map((k) => onOff(k));

/** K23: an ADC figure's codes: those the page's chart shows (components/Inl/export/pageCodes.ts), or all of them. */
const CODES: OptionSpec = { key: 'codes', type: 'choice', values: ['page', 'all'], default: 'page' };

const DAC: readonly SourceKind[] = ['dac'];
const ADC: readonly SourceKind[] = ['adc'];
const THEORY: readonly SourceKind[] = ['theory'];

/** K19c (BL478): the theory's figures by id in lower case, in reading order (a unit test holds them to THEORY_FIGS). */
export const THEORY_IDS: readonly string[] = Object.freeze([
  'dacadc', 'anatomy', 'lines', 'sum', 'offsetgain', 'nonmono', 'visits', 'blocks', 'runterm', 'normalise', 'drift', 'topbit', 'weights', 'carry',
  'allan', 'resolution', 'ramp', 'sine', 'stepped', 'bit0', 'lsbdef',
]);

/** Every item, in the order the Add figure menu lists them (charts, then data and documents). */
export const CATALOG: readonly CatalogKind[] = Object.freeze([
  { kind: 'transfer', group: 'results', sources: DAC, needs: ['codes2'], formats: 'figure' },
  // K26b (BL892): K7p's choices of the Analyser's Show ▾ per figure (off by default; Add the chart shown copies them).
  { kind: 'inl', group: 'results', sources: DAC, needs: ['codes2'], formats: 'figure', options: [{ key: 'wpoly', type: 'choice', values: ['on', 'off'], default: 'off' }] },
  { kind: 'dnl', group: 'results', sources: DAC, needs: ['codes2'], formats: 'figure' },
  { kind: 'hist', group: 'results', sources: DAC, needs: ['codes2'], formats: 'figure' },
  // K19a (BL488): INL over DNL as (a) and (b) on one code axis (lib/inl/export/stack.ts); not in the session script.
  {
    kind: 'inl-dnl', group: 'results', sources: DAC, needs: ['codes2'], formats: 'figure', composed: true,
    options: [{ key: 'letters', type: 'choice', values: ['on', 'off'], default: 'on' }, { key: 'sharex', type: 'choice', values: ['on', 'off'], default: 'on' }],
  },
  // K27b (BL893): the levels over their INL, the runs over the two directions, an ADC's counts over its transitions.
  { kind: 'transfer-inl', group: 'results', sources: DAC, needs: ['codes2'], formats: 'figure', composed: true, options: [onOff('letters', true), onOff('sharex', true)] },
  { kind: 'runs', group: 'compare', sources: DAC, needs: ['runs'], formats: 'figure', options: GUIDES },
  { kind: 'updown', group: 'compare', sources: DAC, needs: ['runs'], formats: 'figure', options: [onOff('udBars'), onOff('keepOffset'), ...GUIDES] },
  { kind: 'runs-updown', group: 'compare', sources: DAC, needs: ['runs'], formats: 'figure', composed: true, options: [onOff('letters', true), onOff('sharex', true), onOff('udBars'), onOff('keepOffset'), ...GUIDES] },
  { kind: 'drift', group: 'compare', sources: DAC, oneCode: true, needs: ['codes'], formats: 'figure' },
  { kind: 'noise', group: 'compare', sources: DAC, needs: ['codes'], formats: 'figure', options: [{ key: 'pairNoise', type: 'choice', values: ['on', 'off'], default: 'off' }, { key: 'ratio', type: 'choice', values: ['on', 'off'], default: 'off' }] },
  { kind: 'pair', group: 'compare', sources: DAC, pairOnly: true, needs: ['pair'], formats: 'figure', options: GUIDES },
  { kind: 'logs', group: 'compare', sources: DAC, needs: ['sources'], formats: 'figure', options: GUIDES },
  { kind: 'bits', group: 'arch', sources: DAC, needs: ['bits'], formats: 'figure' },
  { kind: 'allan', group: 'arch', sources: DAC, oneCode: true, needs: ['allan'], formats: 'figure', options: [{ key: 'ci', type: 'choice', values: ['on', 'off'], default: 'off' }] },
  { kind: 'model', group: 'drift', sources: DAC, needs: ['drift'], formats: 'figure' },
  // K26b (BL897): the pair's Drift model over P's and N's (Show ▾ "P and N beside") as (a), (b), (c), each on its own
  // log's clock (stack.ts); not in the session script.
  { kind: 'model-pn', group: 'drift', sources: DAC, pairOnly: true, needs: ['drift'], formats: 'figure', composed: true, options: [{ key: 'letters', type: 'choice', values: ['on', 'off'], default: 'on' }] },
  { kind: 'aux', group: 'drift', sources: DAC, oneCode: true, needs: ['aux'], formats: 'figure' },
  { kind: 'adc-hist', group: 'adc', sources: ADC, needs: ['adcHist'], formats: 'figure', options: [CODES] },
  { kind: 'adc-trans', group: 'adc', sources: ADC, needs: ['adc'], formats: 'figure', options: [CODES] },
  { kind: 'adc-hist-trans', group: 'adc', sources: ADC, needs: ['adcHist'], formats: 'figure', composed: true, options: [onOff('letters', true), onOff('sharex', true), CODES] },
  // K27b (BL893): two figures of the list as one (parts.ts); of no source type, so Add figure never lists it.
  { kind: 'combined', group: 'results', sources: [], needs: [], formats: 'figure', composed: true, options: [onOff('letters', true), onOff('sharex', true)] },
  {
    kind: 'sweep', group: 'sweep', sources: ['sweep'], needs: ['lanes'], formats: 'figure',
    options: [{ key: 'lanes', type: 'text', default: '' }, { key: 'from', type: 'number', default: 0 }, { key: 'to', type: 'number', default: 0 }],
  },
  { kind: 'settling', group: 'settling', sources: ['settling'], needs: ['steps'], formats: 'figure',
    // K27c (BL891): `of`, `bandLen` and `atMs` say what it is of (settlingOf.ts).
    options: [{ key: 'offsets', type: 'number', default: 0 }, { key: 'of', type: 'choice', values: ['', 'band', 'step'], default: '' }, { key: 'bandLen', type: 'number', default: 0 }, { key: 'atMs', type: 'number', default: 0 }] },
  // K19c (BL478): the theory's 21 figures in reading order (lib/inl/theory/figures.ts THEORY_FIGS, kinds `theory-<id>`
  // in lower case: lib/inl/export/theoryDraw.ts `theoryKind`), from the one fixed source `theory`, drawn only; the two
  // interactive ones at a position of their own (`delta` in LSB, the ramp's samples `pos` 0 … 6).
  ...THEORY_IDS.map((id): CatalogKind => ({
    kind: `theory-${id}`, group: 'theory', sources: THEORY, needs: [], formats: 'shapes',
    ...(id === 'sum' ? { options: [{ key: 'delta', type: 'number', default: 0 }] } : id === 'ramp' ? { options: [{ key: 'pos', type: 'number', default: 2 }] } : {}),
  })),
  { kind: 'codes-csv', group: 'data', sources: DAC, needs: ['codes'], formats: 'file', ext: 'csv' },
  { kind: 'adc-codes-csv', group: 'data', sources: ADC, needs: ['adc'], formats: 'file', ext: 'csv' },
  // K23: the test's results in the page's words, its typed settings and notes.
  { kind: 'adc-results-csv', group: 'data', sources: ADC, needs: ['adc'], formats: 'file', ext: 'csv' },
  { kind: 'adc-hist-csv', group: 'data', sources: ADC, needs: ['adcHist'], formats: 'file', ext: 'csv' },
  // K23 (BL407): a stepped test's readings per input step and code, and the numpy script of either test.
  { kind: 'adc-steps-csv', group: 'data', sources: ADC, needs: ['adcSteps'], formats: 'file', ext: 'csv' },
  { kind: 'adc-script', group: 'data', sources: ADC, needs: ['adc'], formats: 'file', ext: 'py' },
  { kind: 'visits-csv', group: 'data', sources: DAC, needs: ['codes'], formats: 'file', ext: 'csv' },
  { kind: 'runs-csv', group: 'data', sources: DAC, needs: ['runs'], formats: 'file', ext: 'csv' },
  { kind: 'levels-csv', group: 'data', sources: DAC, needs: ['codes'], formats: 'file', ext: 'csv' },
  // K25a (BL298): the drift model's o(t) and g(t) of a source with one (exportRun.ts `saveDrift`).
  { kind: 'drift-csv', group: 'data', sources: DAC, needs: ['drift'], formats: 'file', ext: 'csv' },
  { kind: 'report-pdf', group: 'data', sources: ['dac', 'adc'], needs: [], formats: 'file', ext: 'pdf' },
  { kind: 'report-html', group: 'data', sources: ['dac', 'adc'], needs: [], formats: 'file', ext: 'html' },
  { kind: 'numpy-script', group: 'data', sources: DAC, needs: ['codes2'], formats: 'file', ext: 'py' },
  // K18c (BL452): one matplotlib script drawing every chart of the source, with the report's numbers.
  { kind: 'session-python', group: 'data', sources: ['dac', 'adc'], needs: [], formats: 'file', ext: 'py' },
] as CatalogKind[]);

const BY_KIND: ReadonlyMap<string, CatalogKind> = new Map(CATALOG.map((k) => [k.kind, k]));

/** The catalogue's entry of `kind`, or undefined. */
export const catalogKind = (kind: string): CatalogKind | undefined => BY_KIND.get(kind);
/** True for a kind of the catalogue (forms.ts drops figures of other kinds). */
export const isCatalogKind = (kind: unknown): kind is string => typeof kind === 'string' && BY_KIND.has(kind);

/** True when `facts` gives what `need` asks for. */
export function hasNeed(need: Need, f: SourceFacts): boolean {
  switch (need) {
    case 'codes':
      return f.codes >= 1;
    case 'codes2':
      return f.codes >= 2;
    case 'runs':
      return f.runs >= 1;
    case 'sources':
      return f.sources >= 1;
    case 'pair':
      return f.pair && f.codes >= 1;
    case 'drift':
      return f.driftModel;
    case 'aux':
      return f.auxiliary;
    case 'bits':
      return f.bits;
    case 'allan':
      return f.allan;
    case 'adc':
      return f.adcMode !== null;
    case 'adcHist':
      return f.adcMode === 'histogram';
    case 'adcSteps':
      return f.adcMode === 'stepped';
    case 'lanes':
      return f.lanes >= 1;
    case 'steps':
      return f.steps >= 1;
  }
}

/** The reason key of a disabled kind. */
export const reasonKey = (need: Need): string => `inl.exp.why.${need}`;

export interface KindState {
  kind: string;
  group: CatalogGroup;
  available: boolean;
  /** The first need missing (`inl.exp.why.<need>`), or null. */
  reason: string | null;
}

/** Every kind of `facts`' source type (the pair's own only on the pair), each available or with its reason. */
export function kindsFor(facts: SourceFacts): KindState[] {
  const out: KindState[] = [];
  for (const k of CATALOG) {
    if (!k.sources.includes(facts.kind) || (k.pairOnly && !facts.pair)) continue;
    let miss: Need | null = null;
    for (const n of k.needs) {
      if (!hasNeed(n, facts)) {
        miss = n;
        break;
      }
    }
    out.push({ kind: k.kind, group: k.group, available: miss === null, reason: miss === null ? null : reasonKey(miss) });
  }
  return out;
}

/** The options a figure of `kind` starts with (on the pair, the layout too). */
export function defaultOptions(kind: string, pair: boolean): Record<string, OptionValue> {
  const out: Record<string, OptionValue> = {};
  const k = BY_KIND.get(kind);
  if (!k) return out;
  for (const o of k.options ?? []) out[o.key] = o.default;
  if (pair && k.formats !== 'file') out[PAIR_LAYOUT.key] = PAIR_LAYOUT.default;
  return out;
}

/** The option specs of `kind` on a source (pair or not). */
export function optionSpecs(kind: string, pair: boolean): readonly OptionSpec[] {
  const k = BY_KIND.get(kind);
  if (!k) return [];
  return pair && k.formats !== 'file' ? [...(k.options ?? []), PAIR_LAYOUT] : (k.options ?? []);
}

/** `options` checked against `kind`'s specs: unknown keys dropped, a value of the wrong type or choice set to the default. */
export function checkOptions(kind: string, pair: boolean, options: Readonly<Record<string, OptionValue>>): Record<string, OptionValue> {
  const out: Record<string, OptionValue> = {};
  for (const o of optionSpecs(kind, pair)) {
    const v = options[o.key];
    const good = o.type === 'choice' ? typeof v === 'string' && (o.values ?? []).includes(v) : o.type === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeof v === 'string';
    out[o.key] = good ? v : o.default;
  }
  return out;
}
