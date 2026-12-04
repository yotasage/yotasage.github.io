// Hostile inputs of security.md §7 (I1, I2): workspaces and archives. generate.mjs writes them to
// fixtures/out/hostile/ for the browser checks (S1b); check.mjs builds them in memory from the same functions.

import { npyHeader, zipBytes } from './formats.mjs';

export const HOSTILE_COLOUR = 'red"); __import__("os").system("calc") #';

function baseWorkspace() {
  return {
    schema: 'ysplot-v1',
    savedAt: '2026-12-04T12:00:00.000Z',
    datasets: [
      {
        id: 'ds_h',
        name: 'hostile.csv',
        runLabel: 'hostile',
        format: 'csv',
        x: [0, 1, 2, 3],
        xName: 'Time',
        xUnit: 's',
        warnings: [],
        channels: [{ id: 'ch_h', name: 'v', unit: 'V', kind: 'analog', values: [0, 1, 0, -1] }],
      },
    ],
    traces: [
      {
        id: 'tr_h',
        datasetId: 'ds_h',
        channelId: 'ch_h',
        label: 'v',
        unit: 'V',
        visible: true,
        color: '#2563eb',
        lineWidth: 1.5,
        lineStyle: 'solid',
        marker: 'none',
        markerSize: 4,
        opacity: 1,
        yAxis: 'left',
        subplot: 0,
      },
    ],
    figure: { title: 'Hostile', mode: 'line', legendPosition: 'upper-right' },
    cursors: { enabled: true, a: 0, b: 1 },
    selectedTraceId: 'tr_h',
  };
}

/**
 * Each case: name, JSON text, and `clean(state)`: returns '' when the loaded state is acceptable (refused documents
 * never reach it), else what is wrong. A case passes when deserializeWorkspace throws or clean() returns ''.
 */
export function hostileWorkspaces() {
  const cases = [];
  const isColour = (c) => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c);

  {
    const w = baseWorkspace();
    Object.assign(w.traces[0], { lineWidth: 'wide', opacity: '1; DROP', visible: 'yes', subplot: 99, lineStyle: 'zigzag' });
    cases.push({
      name: 'wrong-types',
      json: JSON.stringify(w),
      clean: (s) => {
        const t = s.traces[0];
        const bad = [];
        if (typeof t.lineWidth !== 'number' || !(t.lineWidth >= 0 && t.lineWidth <= 20)) bad.push(`lineWidth ${JSON.stringify(t.lineWidth)}`);
        if (typeof t.opacity !== 'number' || !(t.opacity >= 0 && t.opacity <= 1)) bad.push(`opacity ${JSON.stringify(t.opacity)}`);
        if (typeof t.visible !== 'boolean') bad.push(`visible ${JSON.stringify(t.visible)}`);
        if (!['solid', 'dashed', 'dotted', 'dashdot'].includes(t.lineStyle)) bad.push(`lineStyle ${JSON.stringify(t.lineStyle)}`);
        return bad.join(', ');
      },
    });
  }
  {
    const w = baseWorkspace();
    w.traces[0].color = HOSTILE_COLOUR;
    cases.push({
      name: 'hostile-colour',
      json: JSON.stringify(w),
      clean: (s) => (isColour(s.traces[0].color) ? '' : `colour kept as ${JSON.stringify(s.traces[0].color)}`),
    });
  }
  {
    const w = baseWorkspace();
    const text = JSON.stringify(w).replace('"figure":{', '"figure":{"__proto__":{"polluted":true},"constructor":{"prototype":{"x":1}},');
    cases.push({
      name: 'proto-keys',
      json: text,
      clean: (s) => {
        const own = ['__proto__', 'constructor', 'prototype'].filter((k) => Object.prototype.hasOwnProperty.call(s.figure, k));
        return own.length ? `figure keeps own keys ${own.join(', ')}` : '';
      },
    });
  }
  {
    const w = baseWorkspace();
    w.figure.annotations = Array.from({ length: 100_000 }, (_, i) => ({ id: `a${i}`, x: i, y: 0, text: 'x' }));
    cases.push({
      name: 'huge-array',
      json: JSON.stringify(w),
      clean: (s) => (Array.isArray(s.figure.annotations) && s.figure.annotations.length > 1000 ? `annotations kept: ${s.figure.annotations.length}` : ''),
    });
  }
  {
    const w = baseWorkspace();
    w.figure = 'not an object';
    cases.push({
      name: 'figure-not-object',
      json: JSON.stringify(w),
      clean: (s) => (typeof s.figure === 'object' && s.figure !== null ? '' : `figure is ${typeof s.figure}`),
    });
  }
  {
    const w = baseWorkspace();
    w.schema = 'ysplot-v3';
    cases.push({ name: 'newer-schema', json: JSON.stringify(w), clean: () => 'a newer schema was accepted' });
  }
  return cases;
}

/** An .npz whose only array is stored under a path that climbs out of the archive. */
export function traversalNpz() {
  const data = new Float64Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const npy = Buffer.concat([npyHeader('<f8', [8]), Buffer.from(data.buffer)]);
  return zipBytes([{ name: '../../evil/x.npy', data: npy, method: 0 }]);
}
