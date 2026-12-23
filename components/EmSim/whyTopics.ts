// What the EM simulation page needs of the short lines to draw one (Why.tsx): its key and the Theory topic its
// "→ theory" link opens ('' for a line without a link), and the topics there are. The lines' words are in the word
// lists (lib/ui/i18n/emWhys1.ts to emWhys3.ts, English and Norwegian); components/EmSim/whys.ts is the written record
// of every line (label, text, topic) that the harness reads, and is not in the page: its 30 kB of English would be in
// the first load a second time (BL732). scripts/harness/emsim/ui-why.mjs holds this list equal to whys.ts: a line or
// a topic added there is added here, or that check fails.

/** The Theory topics a line, an equation or an example can link to (the ids of Theory.tsx's TOPICS). */
export const TOPIC_IDS: ReadonlySet<string> = new Set([
  'how-to-use',
  'transmission-lines',
  'field-solver',
  'pairs',
  'pair-definitions',
  'coupling',
  'two-speeds',
  'structures',
  'trapezoid',
  'solder-mask',
  'coplanar-ground',
  'copper-thickness',
  'calculators',
  'closed-forms',
  'jlcpcb-calculator',
  'tolerances',
  'via-line',
  'via-pads',
  'via-return',
  'via-stubs',
  'via-tdr',
  'via-sparams',
  'via-limits',
  'full-wave',
  'fw-why',
  'fw-yee',
  'fw-mesh',
  'fw-edges',
  'fw-ports',
  'fw-cost',
  'fw-read',
  'fw-pair',
  'fw-3d',
  'fw-checked',
]);

// Topic → the keys of the lines that link to it; '' → the lines without a link.
const BY_TOPIC: Readonly<Record<string, string>> = {
  '': 'home nav theme whys units link-issues jlc-filter jlc-withdrawn jlc-row summary stackup-widen src sources kicad-board stackup-issues gen-layer gen-remove gen-position trace-reset trace-widen field-scale-kind probe-keys field-scale probe structure-issues target-vary target-input target-use sweep-range sweep-outs plot-cursor sweep-table cancel via-preset via-use-trace via-barrel via-drill via-plating via-shape via-antipad-all via-return-add via-return-remove via-return-planes via-side via-top via-handles via-reset via-add-tap via-remove-sel via-issues waves-length waves-run waves-play waves-time waves-speed waves-loop waves-3d-reset waves-3d-laminate via-port via-tdt via-cursor via-field-qty via-field-scale via-field-probe-keys via-field-probe via-3d-reset via-3d-png via-target-vary via-target-use export-figure export-size export-colour export-format export-scale export-name export-copy export-save export-preview data-set data-format data-numbers data-copy data-save project-save project-open project-link report-paper report-parts report-print eq-open eq-via-open eq-derive',
  'how-to-use': 'undo status copy-link preset kicad jlc-open net-classes to-general class-structure gen-add tools',
  'field-solver': 'digits trace-view handles err solve-status quick flags matrices target-result plot calc-field via-feed-z',
  structures: 'stackup-drawing structure layer',
  'solder-mask': 'mask-laminate mask-copper mask-between mask-er masked',
  tolerances: 'er diel-t tol sweep-input tol-note tol-corners mc mc-stats rank',
  'transmission-lines': 'tand er-freq plane field-on field-qty z0 eeff delay',
  'copper-thickness': 'cu-t calc-kj',
  'jlcpcb-calculator': 'calc-t calc-jlc calc-stated calc-use calc-parts',
  trapezoid: 'etch width',
  pairs: 'layer2 offset field-drive',
  'pair-definitions': 'gap zdiff zcm zodd zeven zdc zdiff-b ztdr zc-kk lines-each target-key via-field-drive',
  'coplanar-ground': 'ground-gap ground-width gen-edges',
  coupling: 'field-line kb kf',
  'two-speeds': 'modes',
  'closed-forms': 'calc-reduced cf calc-neglect calc-none',
  'via-line': 'via-kind via-pitch via-solve via-barrel-z via-section-z via-delay via-lc via-segments via-fields via-3d',
  'via-stubs': 'via-signal via-backdrill via-stubs via-3d-cut',
  'via-pads': 'via-layer-table via-pad via-plane via-antipad via-crossings via-field-side via-3d-fields via-target',
  'via-return': 'via-returns via-3d-laminate',
  'via-tdr': 'via-feeds via-tdr via-tr via-tdr-mode',
  'via-limits': 'via-valid via-flags via-assumptions via-s-ports',
  'fw-why': 'via-next waves-kind',
  'fw-mesh': 'waves-tr',
  'fw-cost': 'waves-backend waves-estimate',
  'fw-yee': 'waves-progress',
  'fw-ports': 'waves-plots waves-notes',
  'fw-checked': 'waves-checked',
  'fw-read': 'waves-player waves-view waves-comp waves-scale',
  'fw-pair': 'waves-mode',
  'fw-3d': 'waves-3d waves-3d-planes waves-3d-cut',
  'via-sparams': 'via-s via-s-mode',
};

/** Every line's key → its topic ('' for none). A key that is not here is not a line of the page. */
export const WHY_TOPIC: ReadonlyMap<string, string> = new Map(Object.entries(BY_TOPIC).flatMap(([t, ks]) => ks.split(' ').map((k) => [k, t] as [string, string])));
