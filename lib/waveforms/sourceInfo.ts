/**
 * What a reader knows about the file beyond its samples (O1c, the dataset info dialog): the reader, the likely
 * instrument and the file's own header fields as text. Kept on the dataset (`PlotSource`), stored with the autosave
 * and the workspace file and checked again when read back (`checkSourceInfo` in lib/plotter/validate.ts). Every string
 * is cut and the field list capped here, when a reader makes it, so a hostile header cannot make it large.
 */

export interface SourceField {
  key: string;
  value: string;
  unit?: string;
}

export interface InstrumentInfo {
  vendor: string;
  /** The model family, e.g. `RTB2000`. */
  family?: string;
  model?: string;
  serial?: string;
  firmware?: string;
}

export interface SourceInfo {
  /** The reader that read the file (a short stable name, e.g. `rsRtb`, `keysightBin`, `delimited`). */
  reader: string;
  instrument?: InstrumentInfo;
  /** The file's own header fields in the file's order. */
  fields: SourceField[];
  byteOrder?: 'little' | 'big';
  /** The sample type the file names, e.g. `UINT16`. */
  dataFormat?: string;
}

export const SOURCE_LIMITS = Object.freeze({
  fields: 64,
  key: 64,
  value: 256,
  unit: 32,
  /** Reader, vendor, family, model, serial, firmware, data format. */
  text: 128,
});

export const BYTE_ORDERS = ['little', 'big'] as const;

/** Printable text only (control characters become spaces), trimmed and cut to `max`. */
export function cleanText(s: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

/** A header field, cut to the limits. */
export function sourceField(key: string, value: string | number, unit?: string): SourceField {
  const f: SourceField = { key: cleanText(key, SOURCE_LIMITS.key), value: cleanText(String(value), SOURCE_LIMITS.value) };
  const u = unit ? cleanText(unit, SOURCE_LIMITS.unit) : '';
  if (u) f.unit = u;
  return f;
}

/** A bounded record: at most `SOURCE_LIMITS.fields` fields, every text cut, empty optional parts left out. */
export function sourceInfo(reader: string, fields: readonly SourceField[], extra: Omit<SourceInfo, 'reader' | 'fields'> = {}): SourceInfo {
  const T = SOURCE_LIMITS.text;
  const out: SourceInfo = { reader: cleanText(reader, T), fields: fields.slice(0, SOURCE_LIMITS.fields).map((f) => sourceField(f.key, f.value, f.unit)) };
  const ins = extra.instrument;
  if (ins && ins.vendor) {
    const i: InstrumentInfo = { vendor: cleanText(ins.vendor, T) };
    for (const k of ['family', 'model', 'serial', 'firmware'] as const) {
      const v = ins[k] ? cleanText(ins[k] as string, T) : '';
      if (v) i[k] = v;
    }
    out.instrument = i;
  }
  if (extra.byteOrder) out.byteOrder = extra.byteOrder;
  if (extra.dataFormat) out.dataFormat = cleanText(extra.dataFormat, T);
  return out;
}

