// What the text of a number field is worth, for `NumberInput` in components/UI/Fields.tsx. The field keeps the
// visitor's own text while it is typed in: a number inside the limits is taken at once, anything else (nothing, half a
// number, a number outside the limits) is not taken and the value in use stays. Only when the field is left or Enter
// is pressed does it settle. Putting a value back while the visitor types joins it to the next key: an emptied field
// that fills with "1" turns a typed 101 into 1101, and a "1" raised to the lowest allowed 72 turns 150 into 7250.

/** The number a field's text gives while it is typed, or null when the text is not taken as it stands. */
export function numberTyped(text: string, min: number, max: number, integer: boolean): number | null {
  if (text.trim() === '') return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n)) ? n : null;
}

/**
 * The number a field takes when it is left or Enter is pressed: the typed one, brought to a whole number and inside
 * the limits where it is not; `inUse` when the text is no number at all.
 */
export function numberSettled(text: string, inUse: number, min: number, max: number, integer: boolean): number {
  if (text.trim() === '') return inUse;
  const n = Number(text);
  if (!Number.isFinite(n)) return inUse;
  return Math.min(max, Math.max(min, integer ? Math.round(n) : n));
}
