// Instrument control (step C7e): the visitor's own order of the cards and of the bench view's fronts. Framework-free.
//
// An order is a list of instrument keys (`<model>:<serial>`) kept in the page's settings (`cardOrder`,
// `frontOrder`); the two are independent. What the order does not name follows it in the page's own order (meters
// first, each kind by serial), so a new instrument goes last. A key whose instrument is not shown now (hidden by
// Remove, not plugged in, the simulated bench switched off) keeps its place in the list: shown again, it is where it
// was. Forget completely drops the key (`dropKey`). A move reorders only the instruments shown; each key that is
// not shown stays at its index of the full list.

/** At most this many keys are kept in an order; past it the oldest keys not shown now are dropped first. */
export const ORDER_MAX = 200;
const KEY_MAX = 120;

/** A stored order: unique strings of a sensible length, at most `ORDER_MAX`; anything else is left out. */
export function readOrder(v: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(v)) return out;
  for (const k of v) if (typeof k === 'string' && k !== '' && k.length <= KEY_MAX && !out.includes(k) && out.length < ORDER_MAX) out.push(k);
  return out;
}

/** The items in the order's places; those it does not name after them, in the order they were given. */
export function ordered<T extends { readonly key: string }>(items: readonly T[], order: readonly string[]): T[] {
  if (order.length === 0 || items.length < 2) return [...items];
  const at = new Map<string, number>();
  order.forEach((k, i) => at.set(k, i));
  return items
    .map((item, i) => ({ item, i, o: at.get(item.key) }))
    .sort((a, b) => (a.o !== undefined && b.o !== undefined ? a.o - b.o : a.o !== undefined ? -1 : b.o !== undefined ? 1 : a.i - b.i))
    .map((x) => x.item);
}

/**
 * The order after moving `key` to place `to` (0-based) among `shown`, the keys shown now in their present order (as
 * `ordered` gave them). The full list is the order with the shown keys it lacks appended; the shown keys' slots in
 * it take the moved sequence, and every other key keeps its slot. Unchanged (the same array) when nothing moves.
 */
export function moveKey(order: readonly string[], shown: readonly string[], key: string, to: number): readonly string[] {
  const from = shown.indexOf(key);
  if (from < 0) return order;
  const target = Math.max(0, Math.min(shown.length - 1, Math.round(to)));
  if (target === from) return order;
  const seen = new Set(shown);
  const full = [...order, ...shown.filter((k) => !order.includes(k))];
  const moved = shown.filter((k) => k !== key);
  moved.splice(target, 0, key);
  let n = 0;
  const next = full.map((k) => (seen.has(k) ? moved[n++] : k));
  return trim(next, seen);
}

/** One place earlier (`delta` −1) or later (+1) among the shown keys; unchanged at either end. */
export function stepKey(order: readonly string[], shown: readonly string[], key: string, delta: number): readonly string[] {
  const from = shown.indexOf(key);
  return from < 0 ? order : moveKey(order, shown, key, from + delta);
}

/** The order without `key` (Forget completely); the same array when it was not there. */
export function dropKey(order: readonly string[], key: string): readonly string[] {
  return order.includes(key) ? order.filter((k) => k !== key) : order;
}

/** At most `ORDER_MAX` keys: the first keys not shown now go first. */
function trim(keys: string[], shown: ReadonlySet<string>): string[] {
  let extra = keys.length - ORDER_MAX;
  if (extra <= 0) return keys;
  return keys.filter((k) => shown.has(k) || extra-- <= 0);
}
