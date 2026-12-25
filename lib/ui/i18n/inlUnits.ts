// K15 (BL264, BL273): the INL & DNL analyser's words of the units (LSB, V, % FS) and of the datasheet limits (one number
// in its unit, per code range, a curve, the check of the value alone); registered in English with the analyser's first
// load (lib/ui/i18nRegister/inl.ts). Norwegian in inlUnitsNb.ts.
export const en = {
  'inl.unit.label': 'Units',
  'inl.lim.perRange': 'per code range ({u})',
  'inl.lim.asCurve': 'as a curve ({u})',
  'inl.lim.formElse': '{form}, {v} elsewhere',
  'inl.lim.tile2': 'Limits ({what})',
  'inl.lim.titleValue': 'A code passes when its value alone lies inside the typed limit',
  // K26a (BL886): with no ideal line (Linearity › Ideal line: None) % FS is of the measured span.
  'inl.unit.pctSpan': '% FS here is of the measured span: no ideal line is used',
} as const;
