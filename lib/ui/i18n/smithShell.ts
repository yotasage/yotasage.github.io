// The words of the Smith chart's frame: its title, workspaces, status note and Teaching callouts.
export const en = {
  'smith.pageTitle': 'Smith Chart · yotasage',
  'smith.title': 'Smith Chart',
  'smith.workbench': 'Workbench',
  'smith.learn': 'Learn & Challenges',
  'smith.theory': 'Theory & References',
  'smith.inspectorTabsAria': 'Inspector tools',
  'smith.tab.circuit': 'Circuit',
  'smith.tab.solver': 'Solver',
  'smith.tab.sweep': 'Sweep',
  'smith.tab.equations': 'Equations',
  'smith.tab.export': 'Export',
  'smith.theoryTabsAria': 'Theory and reference sections',
  'smith.theoryTab.theory': 'Theory',
  'smith.theoryTab.references': 'References',
  'smith.referencesLead':
    'The sources of the theory on this page, in the order they are first cited.',
  'smith.quick.badge': 'Quick mode',
  'smith.quick.bannerText':
    'Showing Circuit and Export. Switch to Standard for the Solver, Frequency Sweep, and live Equations.',
  'smith.quick.switchStandard': 'Switch to Standard',
  'smith.quick.switchTeaching': 'Try Teaching mode',
  'smith.teaching.gridTitle': 'Reading Z and Y circles',
  'smith.teaching.gridBody':
    'Constant-resistance (r) circles are tangent at the right open-circuit point (Γ = +1), while constant-conductance (g) circles mirror them on the left (Γ = −1). Switch between Z, Y, and ZY grids to read impedance and admittance together.',
  'smith.teaching.circuitTitle': 'Matching with series vs. shunt arcs',
  'smith.teaching.circuitBody':
    'A series reactance walks along a constant-r circle (inductor clockwise, capacitor counter-clockwise). A shunt susceptance walks along a constant-g circle. Drag any handle on the chart to steer a node onto r = 1 or g = 1.',
  'smith.teaching.solverTitle': 'Solver construction circles',
  'smith.teaching.solverBody':
    'Mark one or two parts as unknown and choose a target (such as VSWR = 1). The solver intersects the forward locus from the load with the reverse locus from the goal — yielding two, one, or zero exact matches.',
  'smith.teaching.sweepTitle': 'Frequency sweep bandwidth & Q',
  'smith.teaching.sweepBody':
    'Lumped elements match at f₀ and spread into a frequency trace across the band. Higher intermediate Q = |x|/r narrows the VSWR bandwidth; place markers to inspect return loss and impedance at the band edges.',
  'smith.teaching.equationsTitle': 'Live equations & cross-highlighting',
  'smith.teaching.equationsBody':
    'Hover or focus any variable to highlight its arc, node, or readout row on the chart. Click a derivation link to inspect the full algebraic steps.',
} as const;
