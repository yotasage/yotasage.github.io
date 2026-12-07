// The plotter's words for linked cursors across lanes (N3), English and Norwegian together. Registered with the
// plotter's first words in lib/ui/i18nRegister/plotter.ts (the palette names the switch), as plotterSweep.ts.
export const en = {
  'plotter.linked.title': 'Cursors in each lane',
  'plotter.linked.toggle': 'Values in every lane',
  'plotter.linked.toggleTip': 'Shows each lane’s values where the A and B cursors cross its traces, on the plot and in exports.',
  'plotter.linked.lane': 'Lane {n}',
  'plotter.linked.laneHead': 'Lane {n} · ΔX {dx} · 1 / ΔX {inv}',
  'plotter.linked.crowded': 'A lane too low for all its values shows its first trace on the plot; this table lists them all.',
  'plotter.linked.cmdShow': 'Show cursor values in every lane',
  'plotter.linked.cmdHide': 'Hide cursor values in every lane',
};

export const nb: Record<keyof typeof en, string> = {
  'plotter.linked.title': 'Markører i hvert felt',
  'plotter.linked.toggle': 'Verdier i hvert felt',
  'plotter.linked.toggleTip': 'Viser verdiene i hvert felt der markørene A og B krysser kurvene, i plottet og i eksporter.',
  'plotter.linked.lane': 'Felt {n}',
  'plotter.linked.laneHead': 'Felt {n} · ΔX {dx} · 1 / ΔX {inv}',
  'plotter.linked.crowded': 'Et felt som er for lavt for alle verdiene, viser den første kurven i plottet; denne tabellen viser alle.',
  'plotter.linked.cmdShow': 'Vis markørverdier i hvert felt',
  'plotter.linked.cmdHide': 'Skjul markørverdier i hvert felt',
};
