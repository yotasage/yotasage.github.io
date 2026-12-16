// What the generic probes observe, as the small shapes they use (so a page's `document` and `window`, a worker's
// `self`, and the fakes in tests all fit). Each probe feature-detects: an absent object gives one `unavailable` line.

export type Listener = (ev: Event) => void;

export interface ListenerTarget {
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
}

/** Adds listeners and gives a function that removes them all. */
export function listen(target: ListenerTarget, types: readonly string[], fn: Listener): () => void {
  for (const t of types) target.addEventListener(t, fn);
  return () => {
    for (const t of types) target.removeEventListener(t, fn);
  };
}

/** A text clipped to `max` characters (messages from errors and the like). */
export function clip(s: string, max = 500): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
