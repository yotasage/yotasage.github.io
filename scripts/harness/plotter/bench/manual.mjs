// The steps a person takes in Excel and in LTspice's waveform viewer (research.md §6, D36): written down, counted,
// never timed and never automated. Excel 16 (Microsoft 365) is installed but was not opened: the steps use its ribbon's
// menu names. LTspice (26, %LOCALAPPDATA%/Programs/ADI/LTspice/LTspice.exe) is installed but was not opened either:
// its steps come from its documentation's menu names ("from documentation"), counted, not timed.
// Each step is [actions, what]: a click, key or chord, drag, typed entry (one field's text, Enter included) or a
// double-click on a file counts as one action, as for the plotter (session.mjs).

export const MANUAL = {
  'T1/LTspice': {
    source: 'from documentation (LTspice Help: File menu, Waveform Viewer, Cursors); LTspice 26 is installed but was not opened',
    steps: [
      [1, 'Ctrl+O (File > Open)'],
      [1, 'double-click gen-raw-50MB.raw (the viewer opens with no trace drawn)'],
      [1, 'Ctrl+A in the plot (Plot Settings > Add Traces)'],
      [1, 'click V(out) in the list'],
      [1, 'OK'],
      [1, 'right-click the trace name V(out) above the plot'],
      [2, 'Attached Cursor list: open, choose "1st & 2nd"'],
      [1, 'OK'],
      [2, 'drag a zoom box around one rising edge, twice (262 periods in 26 ms)'],
      [1, 'drag cursor 1 to the edge'],
      [6, 'arrow keys until the cursor reads −0.56 V (10 % of ±0.7 V, worked out by hand; estimated)'],
      [1, 'drag cursor 2 up the edge'],
      [6, 'arrow keys until it reads +0.56 V (estimated)'],
    ],
    missing: 'no rise-time readout in the viewer (.meas needs the netlist and a new simulation); one edge only, levels worked out by hand',
  },
  'T2/Excel': {
    source: 'Excel 16 ribbon names; counted, Excel not opened',
    steps: [
      [1, 'double-click t2-two-channels.csv in Explorer (opens in Excel)'],
      [1, 'Ctrl+A (the table)'],
      [3, 'Insert > Insert Scatter (X, Y) > Scatter with Straight Lines'],
      [2, 'Chart Elements (+) > Axis Titles'],
      [2, 'click the horizontal axis title, type "Time (ms)" + Enter'],
      [2, 'click the vertical axis title, type "Voltage (V)" + Enter'],
      [2, 'click the chart title, Delete'],
      [4, 'click the chart area, Home, Font Size box, type "8" + Enter'],
      [5, 'Format (chart) > Shape Width: click, type "3.5 in" + Enter; Shape Height: click, type + Enter'],
      [5, 'right-click the chart > Save as Picture…, Save as type: SVG, file name + Enter'],
    ],
    missing: 'no PDF of the chart alone: File > Export > Create PDF prints a whole page (A4 or Letter) with the chart scaled to it; Save as Picture offers SVG and EMF but not PDF',
  },
  'T3/Excel': {
    source: 'Excel 16 ribbon names; counted, Excel not opened',
    steps: [
      [2, 'double-click t3-capture-a.csv, then t3-capture-b.csv in Explorer'],
      [5, 'in B: click column B, Ctrl+C, Alt+Tab to A, click D1, Ctrl+V'],
      [4, 'F1, F2: the 50 % levels, =(MEDIAN(B2:B201)+MEDIAN(B3802:B4001))/2 and the same for D (click + type each)'],
      [4, 'G1, G2: the first row at or above each level, =MATCH(TRUE,INDEX(B2:B4001>=F1,0),0) and for D'],
      [2, 'H1: the shift in samples, =G2-G1'],
      [3, 'E2: B shifted, =INDEX(D:D,ROW()+$H$1); double-click the fill handle'],
      [3, 'I2: the difference, =E2-B2; double-click the fill handle'],
      [4, 'click column A, Ctrl+click B, E, I'],
      [3, 'Insert > Insert Scatter (X, Y) > Scatter with Straight Lines'],
      [3, 'right-click the difference series > Format Data Series > Secondary Axis'],
    ],
    missing: 'aligned to whole samples (1 ns) only: interpolating the crossing needs two more formulas per capture',
  },
};

export const manualCount = (k) => MANUAL[k].steps.reduce((a, [n]) => a + n, 0);
