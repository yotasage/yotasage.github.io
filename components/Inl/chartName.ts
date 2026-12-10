// W4b-2 (B-JS): moved from plotLooks.ts, used only by the parts `inspector` and `look`.
/** A chart kind's name in the page's words (its tab in the strip or More ▾); the Trace section's and the Inspector head's. */
export function chartName(t: (key: string) => string, kind: string): string {
  const keys = kind.startsWith('adc-') ? [`inl.adc.tab.${kind.slice(4)}`] : [`inl.res.tab.${kind}`, `inl.cmp.tab.${kind}`, `inl.arch.tab.${kind}`, `inl.drift.tab.${kind}`];
  for (const k of keys) {
    const v = t(k);
    if (v !== k) return v;
  }
  return kind;
}
