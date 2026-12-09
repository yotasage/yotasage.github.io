// The INL & DNL analyser's extra chart kinds (More ▾): the comparisons (L8b, L8c), the architecture charts (L13b) and
// the drift charts (L12b). Here on their own (V6d, B-JS) so the chart strip and the page's links know them while the
// charts' code (compare*.ts, arch.ts, driftfit.ts) loads only when one is shown (components/Inl/MoreChart.tsx).

export type CompareKind = 'runs' | 'drift' | 'logs' | 'pair' | 'noise' | 'updown';
export const COMPARE_KINDS: readonly CompareKind[] = ['runs', 'drift', 'logs', 'pair', 'noise', 'updown'];

export const ARCH_KINDS = ['bits', 'allan'] as const;
export type ArchKind = (typeof ARCH_KINDS)[number];

export const DRIFT_KINDS = ['model', 'aux'] as const;
export type DriftKind = (typeof DRIFT_KINDS)[number];
