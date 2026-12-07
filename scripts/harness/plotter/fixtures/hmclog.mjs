// N1d-4: synthetic R&S HMC8012 (multimeter) and HMC804x (power supply) logging files, written from the manuals'
// examples (docs/plotter/notes-N1d.md §3.5, §3.6), with the truth each was written from: X as seconds after the first
// row (clock time, the day added after midnight), the time origin (the header's local date and the first time), every
// value as the number its text means, units and header fields; a flagged row keeps its reading and each flag text is a
// digital channel (N1d-6). Used by check-hmclog.mjs, ui-formats.mjs and generate.mjs.

const DAY = 86_400_000;
const pad = (n, w) => String(n).padStart(w, '0');
const clock = (ms) => `${pad(Math.floor(ms / 3_600_000) % 24, 2)}:${pad(Math.floor(ms / 60_000) % 60, 2)}:${pad(Math.floor(ms / 1000) % 60, 2)}`;
const stamp = (ms) => `${clock(ms)}:${pad(ms % 1000, 3)}`;

/** A small deterministic generator (the values must be the same in every run). */
function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/**
 * A log: `kind` 'dmm' (HMC8012 title and `Key: value` lines) or 'psu' (`#Key;value`), `model`, `columns`
 * [{ name, unit, digits, scale }], `rows`, `start` (ms after midnight), `stepMs`, `date` [y, m, d] or null, `dc`
 * (decimal comma), `flagEvery` (a `clipped` flag every n rows, dmm), `sep`, `owner` (dmm: the form of the owner's
 * HMC8012, N1d-6: quoted title and `"Key:"; value` lines, `#Key;value` settings, `"Actual Count:";n        ;`, the
 * column line `"…";`, flags `Overrange ` every `flagEvery` rows and `Clipped ` every `clipEvery`, blank flags empty).
 */
export function hmcLogCase(o) {
  const { name, kind, model, columns, rows, start, stepMs, date = [2026, 12, 7], dc = false, flagEvery = 0, clipEvery = 0, sep = ';', seed = 1, owner = false } = o;
  const rnd = lcg(seed);
  const num = (v, digits) => {
    const t = v.toFixed(digits);
    return dc ? t.replace('.', ',') : t;
  };
  const head = [];
  const fields = {};
  const dateText = date ? `${date[0]}-${pad(date[1], 2)}-${pad(date[2], 2)}` : null;
  const stop = start + (rows - 1) * stepMs;
  if (kind === 'dmm' && owner) {
    head.push(`"Rohde&Schwarz ${model} -Log-File"`);
    if (dateText) head.push(`"Date:"; ${dateText}`);
    head.push(`"Start Time:"; ${clock(start)}`, `"Stop Time:"; ${clock(stop % DAY)}`, '', '"Measurement Settings:"', '#ADC Rate;Slow', '#AC Filter;------', '#Input Imp.;10M', '', '', '"Logging Settings:"', '#Mode;Unlimited', `#Logging Interval[s];${(stepMs / 1000).toFixed(3)}`, '#Specified Logging Count;------', '#Specified Logging Time[s];------', '', `"Actual Count:";${String(rows).padEnd(14)};`, '', '');
    head.push(`"${[...columns.map((c) => `${c.name}[${c.unit}]`), 'Flag', 'Timestamp'].join(';')}";`);
    Object.assign(fields, { 'ADC Rate': 'Slow', 'AC Filter': '------', 'Input Imp.': '10M', Mode: 'Unlimited', 'Actual Count': String(rows), 'Start Time': clock(start), Layout: 'R&S HMC8012 log', Functions: columns.map((c) => c.name).join(', ') });
    if (dateText) fields.Date = dateText;
  } else if (kind === 'dmm') {
    head.push(`Rohde&Schwarz ${model} -Log-File`);
    if (dateText) head.push(`Date: ${dateText}`);
    head.push(`Start Time: ${clock(start)}`, `Stop Time: ${clock(stop % DAY)}`, 'Measurement Settings:', '#ADC Rate: Fast', '#AC Filter: ------', '#Input Imp.: 10M', 'Logging Settings:', '#Mode;Unlimited', `#Logging Interval[s];${(stepMs / 1000).toFixed(3)}`, '#Specified Logging Count ------', '#Specified Logging Time[s] -----', `Actual Count: ${rows}`);
    head.push(`"${[...columns.map((c) => `${c.name}[${c.unit}]`), 'Flag', 'Timestamp'].join(';')}"`);
    Object.assign(fields, { 'ADC Rate': 'Fast', 'Input Imp.': '10M', Layout: 'R&S HMC8012 log', Functions: columns.map((c) => c.name).join(', ') });
  } else {
    head.push(`#Device;R&S®${model}`, '#Device Name;Bench supply', '#Format;LOG');
    if (dateText) head.push(`#Date;${dateText}`);
    head.push('#Version;00.014-02.301-03.651', '#Serial No.;123456', '#Mode;Unlimited', `#Logging Interval[s];${(stepMs / 1000).toFixed(3)}`, '#Specified Logging Count;-----', '#Specified Logging Time[s];-----', '#Sequence;Off');
    const chans = columns.length / 2;
    for (let c = 1; c <= chans; c++) head.push(`#CH${c} Voltage Target[V];${(5 * c).toFixed(3)}`, `#CH${c} Current Target[A];${(0.1 * c).toFixed(4)}`, `#CH${c} OVP[V];${(5 * c + 1).toFixed(3)}`, `#CH${c} OPP[W];-----`);
    head.push(`#Start Time;${clock(start)}`, `#Stop Time;${clock(stop % DAY)}`, `#Actual Count; ${rows}`);
    head.push([...columns.map((c) => `${c.name}[${c.unit}]`), 'Timestamp'].join(sep));
    Object.assign(fields, { 'Device Name': 'Bench supply', 'CH1 Voltage Target': '5.000', Layout: 'R&S HMC804x log' });
  }
  Object.assign(fields, { 'Logging Interval': (stepMs / 1000).toFixed(3), 'Decimal mark': dc ? 'comma' : 'point', Rows: String(rows) });
  const lines = head.map((l) => (sep === ';' ? l : l.replace(/;/g, sep)));
  const x = new Float64Array(rows);
  const values = columns.map(() => new Float64Array(rows));
  // The flag texts in the order first written, each with its 0/1 column (the reader's digital channels).
  const flagCols = new Map();
  let flagged = 0;
  let day = 0;
  let prev = start;
  for (let r = 0; r < rows; r++) {
    const abs = start + r * stepMs;
    const tod = abs % DAY;
    if (tod < prev) day += DAY;
    prev = tod;
    x[r] = (day + tod - start) / 1000;
    const flag = clipEvery > 0 && r % clipEvery === clipEvery - 1 ? 'Clipped' : flagEvery > 0 && r % flagEvery === flagEvery - 1 ? (owner ? 'Overrange' : 'clipped') : '';
    const f = columns.map((c, k) => {
      const v = c.scale * (Math.sin(r / 37 + k) + 0.25 * (rnd() - 0.5));
      const t = num(v, c.digits);
      values[k][r] = Number(t.replace(',', '.'));
      return t;
    });
    if (flag) {
      if (!flagCols.has(flag)) flagCols.set(flag, new Float64Array(rows));
      flagCols.get(flag)[r] = 1;
      flagged++;
    }
    if (kind === 'dmm') f.push(flag ? (owner ? `${flag} ` : flag) : owner ? '' : ' ');
    f.push(stamp(tod));
    lines.push(f.join(sep));
  }
  const timeOrigin = date ? new Date(date[0], date[1] - 1, date[2], Math.floor(start / 3_600_000), Math.floor(start / 60_000) % 60, Math.floor(start / 1000) % 60, start % 1000).getTime() / 1000 : null;
  return {
    name,
    text: `${lines.join('\r\n')}\r\n`,
    want: {
      x,
      timeOrigin,
      channels: [...columns.map((c, k) => ({ name: c.name, unit: c.unit === 'Ohm' ? 'Ω' : c.unit, kind: 'analog', values: values[k] })), ...[...flagCols].map(([t, v]) => ({ name: t, unit: 'bit', kind: 'digital', values: v }))],
      fields,
      model,
      flagged,
      flags: [...flagCols].map(([t, v]) => `${t} ${v.reduce((a, b) => a + b, 0)}`).join(', '),
      days: day / DAY,
    },
  };
}

const PSU3 = [1, 2, 3].flatMap((c) => [{ name: `U${c}`, unit: 'V', digits: 3, scale: 5 * c }, { name: `I${c}`, unit: 'A', digits: 4, scale: 0.1 * c }]);

/** The set the check reads (the long one has 200 000 rows at 200 Sa/s). */
export function hmcLogSet() {
  return [
    hmcLogCase({ name: 'hmc8012-manual.csv', kind: 'dmm', model: 'HMC8012', columns: [{ name: 'DCV', unit: 'V', digits: 6, scale: 0.03 }, { name: 'ACV', unit: 'V', digits: 6, scale: 0.005 }], rows: 16, start: 173_974, stepMs: 1001, date: [2016, 2, 8], dc: true, flagEvery: 5, seed: 1 }),
    hmcLogCase({ name: 'hmc8012-dci.csv', kind: 'dmm', model: 'HMC8012', columns: [{ name: 'DCI', unit: 'A', digits: 7, scale: 0.002 }], rows: 500, start: 36_000_000, stepMs: 200, dc: true, flagEvery: 97, seed: 2 }),
    hmcLogCase({ name: 'hmc8012-res.csv', kind: 'dmm', model: 'HMC8012', columns: [{ name: 'RES', unit: 'Ohm', digits: 3, scale: 1000 }], rows: 300, start: 50_000_123, stepMs: 1000, seed: 3 }),
    hmcLogCase({ name: 'hmc8012-temp.csv', kind: 'dmm', model: 'HMC8012', columns: [{ name: 'TEMP', unit: '°C', digits: 2, scale: 25 }], rows: 120, start: 0, stepMs: 60_000, dc: true, seed: 4 }),
    hmcLogCase({ name: 'hmc8012-freq.csv', kind: 'dmm', model: 'HMC8012', columns: [{ name: 'FREQ', unit: 'Hz', digits: 3, scale: 1e5 }], rows: 64, start: 1_000, stepMs: 5, date: null, seed: 5 }),
    hmcLogCase({ name: 'hmc8043-3ch.csv', kind: 'psu', model: 'HMC8043', columns: PSU3, rows: 600, start: 4_815_136, stepMs: 1000, date: [2000, 1, 1], seed: 6 }),
    hmcLogCase({ name: 'hmc8043-comma.csv', kind: 'psu', model: 'HMC8043', columns: PSU3, rows: 250, start: 30_000_000, stepMs: 100, dc: true, seed: 7 }),
    hmcLogCase({ name: 'hmc8041-midnight.csv', kind: 'psu', model: 'HMC8041', columns: PSU3.slice(0, 2), rows: 400, start: DAY - 120_250, stepMs: 500, date: [2026, 12, 31], seed: 8 }),
    hmcLogCase({ name: 'hmc8042-long.csv', kind: 'psu', model: 'HMC8042', columns: PSU3.slice(0, 4), rows: 200_000, start: 43_200_000, stepMs: 5, seed: 9 }),
    hmcLogCase({ name: 'hmc8012-owner-form.csv', kind: 'dmm', model: 'HMC8012', columns: [{ name: 'DCV', unit: 'V', digits: 6, scale: 3 }], rows: 3000, start: DAY - 600_003, stepMs: 49_999, date: [2026, 12, 5], flagEvery: 41, clipEvery: 997, owner: true, seed: 12 }),
    hmcLogCase({ name: 'hmc8042-tab.txt', kind: 'psu', model: 'HMC8042', columns: PSU3.slice(0, 4), rows: 90, start: 7_200_000, stepMs: 1000, sep: '\t', seed: 10 }),
  ];
}

/** Hostile and broken logs: `refuse` (words of the error) or `read` (what must still come out). */
export function hmcLogHostile() {
  const base = hmcLogCase({ name: 'h.csv', kind: 'psu', model: 'HMC8042', columns: PSU3.slice(0, 4), rows: 1000, start: 1000, stepMs: 1000, seed: 11 });
  const lines = base.text.split('\r\n');
  const colLine = lines.findIndex((l) => l.startsWith('U1[V]'));
  const ragged = lines.map((l, i) => (i > colLine && (i - colLine) % 100 === 0 ? l.split(';').slice(0, 3).join(';') : l)).join('\r\n');
  const out = [
    { name: 'no-header.csv', text: lines.slice(colLine).join('\r\n'), notHmc: true },
    { name: 'ragged.csv', text: ragged, read: { rows: 990, malformed: 10 } },
    { name: 'huge-counts.csv', text: base.text.replace('#Actual Count; 1000', '#Actual Count; 999999999999999').replace('#Specified Logging Count;-----', '#Specified Logging Count;4294967295'), read: { rows: 1000, malformed: 0, warning: /999999999999999 value\(s\) were logged; 1000 row/ } },
    { name: 'no-columns.csv', text: lines.slice(0, colLine).join('\r\n'), refuse: /no column line/ },
    { name: 'data-before-columns.csv', text: [...lines.slice(0, colLine), lines[colLine + 1], ...lines.slice(colLine)].join('\r\n'), refuse: /holds data before any column line/ },
    { name: 'header-2mib.csv', text: `#Device;R&S HMC8043\r\n#Format;LOG\r\n${`#Comment;${'x'.repeat(1000)}\r\n`.repeat(2100)}`, refuse: /header|limit|1 MiB|MB/i },
    { name: 'text-values.csv', text: [...lines.slice(0, colLine + 1), ...lines.slice(colLine + 1).map((l) => l.replace(/^[^;]*;[^;]*;[^;]*;[^;]*;/, 'a;b;c;d;'))].join('\r\n'), refuse: /fewer than 2 rows/ },
    { name: 'many-columns.csv', text: `#Device;R&S HMC8043\r\n#Format;LOG\r\n${Array.from({ length: 5000 }, (_, i) => `U${i}[V]`).join(';')};Timestamp\r\n`, refuse: /channel|limit|column/i },
    { name: 'long-line.csv', text: `${lines.slice(0, colLine + 3).join('\r\n')}\r\n${'1.0;'.repeat(500_000)}\r\n${lines.slice(colLine + 3).join('\r\n')}`, read: { rows: 1000, malformed: 0, empty: 1 } },
  ];
  return out;
}
