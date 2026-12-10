/**
 * T2 (phase 9, D70): the index of the theory's figure views. T4: each group of views (one Fig*.tsx with its data module
 * of lib/inl/theory/, `FigModule`) is a lazy chunk of its own, loaded by LazyFig.tsx when one of its figures nears the
 * view or a "Figure n" link jumps to it, so the part `theory` holds only the kit, the placeholders and the words.
 * `FIG_DRAWN` names the figures with a view (Theory.tsx places and numbers only these); `FIG_GROUPS` loads a group's
 * views by id. T3 added offsetGain, visits, carry, allan and ramp; T4 nonMono, runTerm, topBit, weights, sine and
 * stepped; T5 adds the rest.
 */
import type React from 'react';
import type { FigModule } from '../../../lib/inl/theory/figures';

export type FigView = React.ComponentType<{ no: number }>;
type Group = Promise<Readonly<Record<string, FigView>>>;

/** The figures that have a view. */
export const FIG_DRAWN: ReadonlySet<string> = new Set([
  'anatomy', 'lines', 'sum', 'offsetGain', 'nonMono', 'visits', 'runTerm', 'topBit', 'weights', 'carry', 'allan', 'ramp', 'sine', 'stepped',
]);

/** A group's views by figure id, each group one `import()` (its own chunk with its data module). */
export const FIG_GROUPS: Readonly<Partial<Record<FigModule, () => Group>>> = {
  linesFig: () =>
    // @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
    (import('./FigLines') as Promise<typeof import('./FigLines')>).then((m) => ({
      anatomy: m.FigAnatomy, lines: m.FigLinesPair, sum: m.FigSum, offsetGain: m.FigOffsetGain, nonMono: m.FigNonMono,
    })),
  poolFig: () =>
    // @ts-expect-error TS2835: as above.
    (import('./FigPool') as Promise<typeof import('./FigPool')>).then((m) => ({ visits: m.FigVisits, runTerm: m.FigRunTerm, topBit: m.FigTopBit })),
  bitsFig: () =>
    // @ts-expect-error TS2835: as above.
    (import('./FigBits') as Promise<typeof import('./FigBits')>).then((m) => ({ weights: m.FigWeights, carry: m.FigCarry })),
  noiseFig: () =>
    // @ts-expect-error TS2835: as above.
    (import('./FigNoise') as Promise<typeof import('./FigNoise')>).then((m) => ({ allan: m.FigAllan })),
  adcFig: () =>
    // @ts-expect-error TS2835: as above.
    (import('./FigAdc') as Promise<typeof import('./FigAdc')>).then((m) => ({ ramp: m.FigRamp, sine: m.FigSine, stepped: m.FigStepped })),
};
