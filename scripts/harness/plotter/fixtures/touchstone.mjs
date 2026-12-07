// N1d-5: synthetic Touchstone and R&S VNA ASCII (.csv) files with the values that made them, for check-touchstone.mjs
// and the ui's formats area. Each fixture is { name, text, want }: `want` is the dataset the reader must give
// (frequencies, and per trace its name, unit and values computed here from the complex truth, never through the
// reader), plus source fields that must be present. The cases cover what the public files do not: 2-port data order
// 12_21, Lower and Upper matrices, Y, Z, H and G (version 1 normalised, version 2 not), DB/MA/RI in every frequency
// unit, a noise block in both versions, a port count from the rows alone, and the ZNB CSV export of the manual.

const SCALE = { Hz: 1, kHz: 1e3, MHz: 1e6, GHz: 1e9 };
const DEG = 180 / Math.PI;
const FLOOR = 1e-18;

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const num = (v) => v.toPrecision(17);

/** The unit of entry (i, j) (1-based) shown for a parameter; '' plots as dB. */
function entryUnit(p, i, j) {
  if (p === 'Z') return 'Ω';
  if (p === 'Y') return 'S';
  if (p === 'H') return i === 1 && j === 1 ? 'Ω' : i === 2 && j === 2 ? 'S' : '';
  if (p === 'G') return i === 1 && j === 1 ? 'S' : i === 2 && j === 2 ? 'Ω' : '';
  return '';
}

/**
 * A Touchstone file from a seeded complex truth. `matrix` Full/Lower/Upper (Lower/Upper make the truth symmetric),
 * `order` '12_21' or '21_12' (2-port, version 2), `version` 1 or 2, `noise` rows after the network data.
 */
export function touchstoneCase(o) {
  const { name, ports: N, param = 'S', fmt = 'RI', unit = 'GHz', version = 2, matrix = 'Full', order = '21_12', points = 6, R = 50, reference = null, seed = 1, noise = 0, pasted = false, info = false } = o;
  const rnd = lcg(seed);
  const freqs = Array.from({ length: points }, (_, k) => Number((0.5 + k * 0.75 + rnd() * 0.1).toPrecision(9)));
  // Truth: the de-normalised complex values per point, N×N, row-major.
  const truth = freqs.map(() => {
    const m = Array.from({ length: N * N }, () => [rnd() * 2 - 1, rnd() * 2 - 1]);
    if (matrix !== 'Full') for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) m[i * N + j] = m[j * N + i];
    // A few magnitudes far from 1 (and one zero) to test dB and the floor.
    m[0] = [m[0][0] * 1e-3, m[0][1] * 1e-3];
    if (N > 1) m[N * N - 1] = [0, 0];
    return m;
  });
  const norm = (i, j) => {
    if (version !== 1 || param === 'S') return 1;
    const u = entryUnit(param, i + 1, j + 1);
    return u === 'Ω' ? R : u === 'S' ? 1 / R : 1;
  };
  const cell = (re, im) => {
    if (fmt === 'RI') return `${num(re)} ${num(im)}`;
    const m = Math.hypot(re, im);
    const a = Math.atan2(im, re) * DEG;
    return fmt === 'MA' ? `${num(m)} ${num(a)}` : `${num(20 * Math.log10(m > 0 ? m : FLOOR))} ${num(a)}`;
  };
  const lines = [`! synthetic ${name}`];
  if (version === 2) lines.push('[Version] 2.0');
  lines.push(`# ${unit} ${param} ${fmt} R ${R}`);
  if (version === 2) {
    lines.push(`[Number of Ports] ${N}`);
    if (N === 2) lines.push(`[Two-Port Data Order] ${order}`);
    lines.push(`[Number of Frequencies] ${points}`);
    if (noise) lines.push(`[Number of Noise Frequencies] ${noise}`);
    if (reference) lines.push('[Reference]', reference.join(' '));
    if (matrix !== 'Full') lines.push(`[Matrix Format] ${matrix}`);
    if (info) lines.push('[Begin Information]', '1 2 3 4 5 6 7', '[End Information]');
    lines.push('[Network Data]');
  }
  freqs.forEach((f, k) => {
    const m = truth[k];
    const entries = [];
    if (N === 2 && matrix === 'Full' && (version === 1 || order === '21_12')) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) entries.push([i, j]);
    else for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (matrix === 'Full' || (matrix === 'Lower' ? j <= i : j >= i)) entries.push([i, j]);
    const cells = entries.map(([i, j]) => {
      const s = norm(i, j);
      return cell(m[i * N + j][0] / s, m[i * N + j][1] / s);
    });
    // Version 1 with 3+ ports: each row on its own line(s), at most 4 pairs a line; else the record on one line.
    if (N <= 2 || matrix !== 'Full') lines.push(`${num(f)} ${cells.join(' ')}`);
    else {
      for (let i = 0; i < N; i++) {
        const row = cells.slice(i * N, (i + 1) * N);
        for (let c = 0; c < row.length; c += 4) lines.push(`${i === 0 && c === 0 ? num(f) : '   '} ${row.slice(c, c + 4).join(' ')}`);
      }
    }
  });
  if (noise) {
    if (version === 2) lines.push('[Noise Data]');
    else lines.push('! noise parameters');
    for (let k = 0; k < noise; k++) lines.push(`${num(freqs[0] / 2 + k * 0.1)} 0.5 0.4 45 ${version === 1 ? 0.2 : 10}`);
  }
  if (version === 2) lines.push('[End]');
  const scale = SCALE[unit];
  const x = freqs.map((f) => Number(num(f)) * scale);
  const traces = [];
  const order2 = N === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : Array.from({ length: N * N }, (_, k) => [Math.floor(k / N), k % N]);
  const sep = N > 9 ? '_' : '';
  for (const [i, j] of order2) {
    const label = `${param}${i + 1}${sep}${j + 1}`;
    const u = entryUnit(param, i + 1, j + 1);
    const asDb = param === 'S' || u === '';
    const mag = truth.map((m) => {
      const a = Math.hypot(m[i * N + j][0], m[i * N + j][1]);
      return asDb ? 20 * Math.log10(a > FLOOR ? a : FLOOR) : a;
    });
    const deg = truth.map((m) => Math.atan2(m[i * N + j][1], m[i * N + j][0]) * DEG);
    traces.push({ name: `${label} [${asDb ? 'dB' : u}]`, unit: asDb ? 'dB' : u, values: mag });
    traces.push({ name: `${label} [deg]`, unit: 'deg', values: deg });
  }
  const fields = { Ports: String(N), Parameter: param, 'Data format': fmt, 'Frequency unit': unit };
  if (reference) fields.Reference = reference.join(', ');
  if (noise) fields['Noise data'] = `${noise} point(s), not plotted`;
  if (version === 2 && matrix !== 'Full') fields['Matrix format'] = matrix;
  if (version === 2 && N === 2) fields['Two-port data order'] = order;
  return { name: pasted ? `${name}.txt` : name, text: `${lines.join('\n')}\n`, want: { x, traces, fields, format: 'touchstone', reader: 'touchstone' } };
}

/** An R&S VNA ASCII export per the manual (re/im, mag/ang or db/ang per trace; separator; decimal comma). */
export function znbCsvCase(o) {
  const { name, traces: tr, parts = 're', sep = ';', dc = false, points = 51, seed = 3, pre = [] } = o;
  const rnd = lcg(seed);
  const x = Array.from({ length: points }, (_, k) => 300000 + k * 159994000);
  const truth = tr.map(() => x.map(() => [rnd() * 2 - 1, rnd() * 2 - 1]));
  const pfx = parts === 're' ? ['re', 'im'] : parts === 'mag' ? ['mag', 'ang'] : ['db', 'ang'];
  const fmtNum = (v) => {
    const s = v.toFixed(15);
    return dc ? s.replace('.', ',') : s;
  };
  const head = ['freq', ...tr.flatMap((t) => [`${pfx[0]}${t}`, `${pfx[1]}${t}`])];
  const lines = [...pre, `${head.join(sep)}${sep}`];
  x.forEach((f, k) => {
    const cells = [fmtNum(f)];
    for (let t = 0; t < tr.length; t++) {
      const [re, im] = truth[t][k];
      const m = Math.hypot(re, im);
      const a = Math.atan2(im, re) * DEG;
      if (parts === 're') cells.push(fmtNum(re), fmtNum(im));
      else if (parts === 'mag') cells.push(fmtNum(m), fmtNum(a));
      else cells.push(fmtNum(20 * Math.log10(m)), fmtNum(a));
    }
    lines.push(`${cells.join(sep)}${sep}`);
  });
  // The values as written (15 decimals), then the trace.
  const back = (s) => Number(dc ? s.replace(',', '.') : s);
  const traces = [];
  tr.forEach((t, ti) => {
    const u = t.lastIndexOf('_');
    const label = `${t.slice(0, u)} ${t.slice(u + 1)}`;
    const mag = truth[ti].map(([re, im]) => {
      if (parts === 're') return 20 * Math.log10(Math.hypot(back(fmtNum(re)), back(fmtNum(im))));
      const m = Math.hypot(re, im);
      return parts === 'mag' ? 20 * Math.log10(back(fmtNum(m))) : back(fmtNum(20 * Math.log10(m)));
    });
    const deg = truth[ti].map(([re, im]) => (parts === 're' ? Math.atan2(back(fmtNum(im)), back(fmtNum(re))) * DEG : back(fmtNum(Math.atan2(im, re) * DEG))));
    traces.push({ name: `${label} [dB]`, unit: 'dB', values: mag }, { name: `${label} [deg]`, unit: 'deg', values: deg });
  });
  return { name, text: `${lines.join('\r\n')}\r\n`, want: { x, traces, fields: { Layout: 'R&S VNA ASCII export', Traces: String(tr.length), 'Decimal comma': dc ? 'yes' : 'no' }, format: 'csv', reader: 'rsZnbCsv', instrument: 'Rohde & Schwarz' } };
}

const S4P_TRACES = Array.from({ length: 16 }, (_, k) => `Trc${k + 1}_S${Math.floor(k / 4) + 1}${(k % 4) + 1}`);

/** Every synthetic case of N1d-5. */
export function touchstoneSet() {
  return [
    touchstoneCase({ name: 't2-order12.ts', ports: 2, order: '12_21', fmt: 'RI', unit: 'MHz', reference: [50, 75], seed: 11 }),
    touchstoneCase({ name: 't2-order21.s2p', ports: 2, order: '21_12', fmt: 'DB', unit: 'GHz', seed: 12 }),
    touchstoneCase({ name: 't2-lower.ts', ports: 3, matrix: 'Lower', fmt: 'MA', unit: 'Hz', seed: 13, info: true }),
    touchstoneCase({ name: 't2-upper.ts', ports: 4, matrix: 'Upper', fmt: 'RI', unit: 'kHz', reference: [50, 50, 25, 100], seed: 14 }),
    touchstoneCase({ name: 't1-y.s2p', ports: 2, version: 1, param: 'Y', fmt: 'RI', R: 50, seed: 15 }),
    touchstoneCase({ name: 't1-z.s3p', ports: 3, version: 1, param: 'Z', fmt: 'MA', R: 75, seed: 16 }),
    touchstoneCase({ name: 't2-z.ts', ports: 1, param: 'Z', fmt: 'DB', unit: 'MHz', R: 20, seed: 17, points: 9 }),
    touchstoneCase({ name: 't1-h.s2p', ports: 2, version: 1, param: 'H', fmt: 'MA', R: 50, seed: 18 }),
    touchstoneCase({ name: 't2-g.ts', ports: 2, param: 'G', fmt: 'RI', R: 50, seed: 19, order: '12_21' }),
    touchstoneCase({ name: 't1-noise.s2p', ports: 2, version: 1, fmt: 'MA', noise: 3, seed: 20 }),
    touchstoneCase({ name: 't2-noise.ts', ports: 2, fmt: 'RI', noise: 4, seed: 21 }),
    touchstoneCase({ name: 't1-wrapped', ports: 5, version: 1, fmt: 'RI', unit: 'MHz', seed: 22, pasted: true }),
    touchstoneCase({ name: 'picovna.s2p', ports: 2, version: 1, fmt: 'DB', unit: 'MHz', seed: 23, points: 201 }),
    touchstoneCase({ name: 't1-11port.s11p', ports: 11, version: 1, fmt: 'MA', seed: 24, points: 3 }),
  ];
}

export function znbCsvSet() {
  return [
    znbCsvCase({ name: 'znb-manual.csv', traces: ['Trc1_S21', 'Mem2[Trc1]_S21'], parts: 're' }),
    znbCsvCase({ name: 'znb-s4p.csv', traces: S4P_TRACES, parts: 're', points: 201, seed: 5 }),
    znbCsvCase({ name: 'znb-db-dc.csv', traces: ['Trc1_S11', 'Trc2_S21'], parts: 'db', dc: true, seed: 6 }),
    znbCsvCase({ name: 'znb-mag-comma.csv', traces: ['Trc1_S11'], parts: 'mag', sep: ',', seed: 7 }),
    znbCsvCase({ name: 'znb-tab.csv', traces: ['Trc3_S12'], parts: 're', sep: '\t', seed: 8 }),
  ];
}

/** Files that must be refused, with the words the message must hold. */
export function touchstoneHostile() {
  const ok2 = '1 0.1 0 0.2 0 0.3 0 0.4 0\n2 0.1 0 0.2 0 0.3 0 0.4 0\n';
  return [
    { name: 'ports-huge.ts', text: '[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 1000000\n[Network Data]\n', words: /channels|limit/i },
    { name: 'ports-bad.ts', text: '[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] two\n', words: /port count/ },
    { name: 'freqs-huge.ts', text: '[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 1\n[Number of Frequencies] 1000000000000\n', words: /rows|limit/i },
    { name: 'ref-count.ts', text: `[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 2\n[Two-Port Data Order] 12_21\n[Reference] 50 50 50\n[Network Data]\n${ok2}`, words: /\[Reference\] has 3/ },
    { name: 'order-bad.ts', text: `[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 2\n[Two-Port Data Order] 22_11\n${ok2}`, words: /12_21 or 21_12/ },
    { name: 'word.s2p', text: `# GHz S RI R 50\n1 0.1 0 0.2 zero 0.3 0 0.4 0\n${ok2}`, words: /"zero" is not a number/ },
    { name: 'ext-clash.s2p', text: `[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 3\n${ok2}`, words: /says 3/ },
    { name: 'one-point.s1p', text: '# MHz S MA R 50\n2 0.894 -12.136\n', words: /fewer than 2/ },
    { name: 'h-3port.s3p', text: '# GHz H MA R 50\n1 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1 0\n2 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1 0\n', words: /2-ports only/ },
  ];
}
