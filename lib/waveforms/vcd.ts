/**
 * IEEE 1364 Value Change Dump (.vcd) parser.
 * Parses $timescale, hierarchical $scope/$upscope, 1-bit scalars and multi-bit
 * vector buses ($var), $dumpvars, and #timestamp transitions into native
 * DigitalTrack channels plus analog step projections for measurements.
 */

import {
  DigitalTrack,
  WaveformChannel,
  WaveformDataset,
  basenameNoExt,
  makeWaveformId,
} from './types';
import { checkCount, checkHeader, checkValues, waveformLimits } from './limits';

interface VcdVarDef {
  idCode: string;
  name: string;
  fullPath: string;
  scope: string;
  width: number;
}

const TIMESCALE_MULT: Record<string, number> = {
  s: 1,
  ms: 1e-3,
  us: 1e-6,
  ns: 1e-9,
  ps: 1e-12,
  fs: 1e-15,
};

function parseTimescale(raw: string): number {
  const cleaned = raw.trim().toLowerCase();
  const match = cleaned.match(/(\d+(?:\.\d+)?)\s*(fs|ps|ns|us|ms|s)/);
  if (!match) return 1e-9;
  const num = Number.parseFloat(match[1]);
  const mult = TIMESCALE_MULT[match[2]] ?? 1e-9;
  return (Number.isFinite(num) ? num : 1) * mult;
}

/** Parse a binary VCD value string ('0', '1', '1010', 'x', 'z') into numeric value (NaN if X/Z). */
export function vcdValueToNumber(val: string): number {
  const lower = val.toLowerCase();
  if (lower.includes('x') || lower.includes('z') || lower.includes('u')) {
    return Number.NaN;
  }
  const n = Number.parseInt(lower, 2);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** Format a digital value string according to width and radix. */
export function formatDigitalValue(
  val: string,
  width: number,
  radix: 'hex' | 'dec' | 'bin'
): string {
  const lower = val.toLowerCase();
  if (width <= 1) return lower.toUpperCase();
  if (lower.includes('x')) return 'X';
  if (lower.includes('z')) return 'Z';
  const padded = lower.padStart(width, '0');
  if (radix === 'bin') return `0b${padded}`;
  const num = Number.parseInt(padded, 2);
  if (!Number.isFinite(num)) return padded;
  if (radix === 'dec') return String(num);
  const hexDigits = Math.max(1, Math.ceil(width / 4));
  return `0x${num.toString(16).toUpperCase().padStart(hexDigits, '0')}`;
}

export function parseVcdText(
  text: string,
  filename: string,
  runLabelOverride?: string
): WaveformDataset {
  const endDefsIdx = text.indexOf('$enddefinitions');
  if (endDefsIdx < 0) {
    throw new Error('Invalid VCD file: missing $enddefinitions header block.');
  }
  const r = vcdReader();
  r.header(text.slice(0, endDefsIdx));
  // The body starts at the `$end` of `$enddefinitions` itself (its `definitions $end` tail is skipped as tokens).
  for (const rawLine of text.slice(endDefsIdx + 4).split(/\r?\n/)) r.line(rawLine);
  return r.finish(filename, runLabelOverride);
}

export interface VcdReader {
  /** The text before `$enddefinitions` (checked against the header cap). */
  header(headerPart: string): void;
  /** One body line (the text from the `$end` of `$enddefinitions` on, split at line ends). */
  line(rawLine: string): void;
  finish(filename: string, runLabelOverride?: string): WaveformDataset;
}

/**
 * The VCD parser fed in pieces (P4a): `parseVcdText` gives it the whole text, the streaming reader
 * (`stream/vcd.ts`) the header and then each line as it arrives, so both give the same dataset.
 */
export function vcdReader(): VcdReader {
  const warnings: string[] = [];
  const scopeStack: string[] = [];
  const varsById = new Map<string, VcdVarDef[]>();
  const orderedVars: VcdVarDef[] = [];
  let timescaleSec = 1e-9;
  const lim = waveformLimits();
  const transTimes = new Map<string, number[]>();
  const transVals = new Map<string, string[]>();
  const allTimestamps = new Set<number>();
  let currentTime = 0;
  let maxTime = 0;
  let transitions = 0;
  const maxTransitions = lim.maxTransitions;

  function header(headerPart: string): void {
  checkHeader(headerPart.length, lim.maxVcdHeaderBytes);
  // Parse header commands delimited by $... $end
  const cmdRegex = /\$([a-zA-Z_]+)([\s\S]*?)\$end/g;
  let match: RegExpExecArray | null;
  while ((match = cmdRegex.exec(headerPart)) !== null) {
    const cmd = match[1].toLowerCase();
    const arg = match[2].trim();
    if (cmd === 'timescale') {
      timescaleSec = parseTimescale(arg);
    } else if (cmd === 'scope') {
      const parts = arg.split(/\s+/);
      if (parts.length >= 2) scopeStack.push(parts[1]);
    } else if (cmd === 'upscope') {
      scopeStack.pop();
    } else if (cmd === 'var') {
      // $var wire 8 ! dac_code [7:0] $end
      const parts = arg.split(/\s+/);
      if (parts.length >= 4) {
        const width = Math.max(1, Number.parseInt(parts[1], 10) || 1);
        const idCode = parts[2];
        const refName = parts.slice(3).join('');
        const scope = scopeStack.join('.');
        const fullPath = scope ? `${scope}.${refName}` : refName;
        const def: VcdVarDef = { idCode, name: refName, fullPath, scope, width };
        checkCount('signals', orderedVars.length + 1, lim.maxSignals);
        orderedVars.push(def);
        const list = varsById.get(idCode) ?? [];
        list.push(def);
        varsById.set(idCode, list);
      }
    }
  }

  if (orderedVars.length === 0) {
    throw new Error('VCD file contains no $var signal definitions.');
  }

  // Transition buffers keyed by idCode
  for (const idCode of varsById.keys()) {
    transTimes.set(idCode, []);
    transVals.set(idCode, []);
  }
  }

  // Parse value changes
  function line(rawLine: string): void {
    const line = rawLine.trim();
    if (!line) return;
    if (line.startsWith('$')) {
      // Skip $dumpvars, $dumpoff, $dumpon, $comment, $end
      return;
    }

    // Multiple tokens can appear on one line in VCD
    const tokens = line.split(/\s+/);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok || tok.startsWith('$')) continue;

      if (tok.startsWith('#')) {
        const ticks = Number.parseFloat(tok.slice(1));
        if (Number.isFinite(ticks)) {
          currentTime = ticks * timescaleSec;
          if (currentTime > maxTime) maxTime = currentTime;
          allTimestamps.add(currentTime);
        }
        continue;
      }

      const first = tok[0];
      if (first === '0' || first === '1' || first === 'x' || first === 'X' || first === 'z' || first === 'Z') {
        const idCode = tok.slice(1);
        const tArr = transTimes.get(idCode);
        const vArr = transVals.get(idCode);
        if (tArr && vArr) {
          const vNorm = first.toLowerCase();
          // Deduplicate same-timestamp update
          if (tArr.length > 0 && tArr[tArr.length - 1] === currentTime) {
            vArr[vArr.length - 1] = vNorm;
          } else {
            if (++transitions > maxTransitions) checkCount('transitions', transitions, maxTransitions);
            tArr.push(currentTime);
            vArr.push(vNorm);
          }
          allTimestamps.add(currentTime);
        }
      } else if (first === 'b' || first === 'B') {
        const bits = tok.slice(1).toLowerCase();
        const idCode = tokens[i + 1];
        if (idCode) {
          i++;
          const tArr = transTimes.get(idCode);
          const vArr = transVals.get(idCode);
          if (tArr && vArr) {
            if (tArr.length > 0 && tArr[tArr.length - 1] === currentTime) {
              vArr[vArr.length - 1] = bits;
            } else {
              if (++transitions > maxTransitions) checkCount('transitions', transitions, maxTransitions);
            tArr.push(currentTime);
              vArr.push(bits);
            }
            allTimestamps.add(currentTime);
          }
        }
      } else if (first === 'r' || first === 'R') {
        // Real number value in VCD
        const valStr = tok.slice(1);
        const idCode = tokens[i + 1];
        if (idCode) {
          i++;
          const tArr = transTimes.get(idCode);
          const vArr = transVals.get(idCode);
          if (tArr && vArr) {
            if (++transitions > maxTransitions) checkCount('transitions', transitions, maxTransitions);
            tArr.push(currentTime);
            vArr.push(valStr);
            allTimestamps.add(currentTime);
          }
        }
      }
    }
  }

  function finish(filename: string, runLabelOverride?: string): WaveformDataset {
  const sortedTimes = Array.from(allTimestamps).sort((a, b) => a - b);
  if (sortedTimes.length === 0) {
    sortedTimes.push(0, timescaleSec * 10);
    warnings.push('No timestamp transitions found in VCD; synthesized default span.');
  } else if (sortedTimes.length === 1) {
    sortedTimes.push(sortedTimes[0] + timescaleSec * 10);
  }

  checkCount('rows', sortedTimes.length, lim.maxRows);
  checkValues(sortedTimes.length, orderedVars.length + 1);
  const x = Float64Array.from(sortedTimes);
  const runLabel = runLabelOverride || basenameNoExt(filename);
  const channels: WaveformChannel[] = [];

  for (const def of orderedVars) {
    const tList = transTimes.get(def.idCode) ?? [];
    const vList = transVals.get(def.idCode) ?? [];
    const timesArr = Float64Array.from(tList.length ? tList : [x[0]]);
    const valsArr = vList.length ? [...vList] : ['0'];

    // Project ZOH values onto unified x grid so stats/FFT/math work seamlessly on VCD channels too
    const projected = new Float64Array(x.length);
    let ptr = 0;
    let curVal = vcdValueToNumber(valsArr[0]);
    for (let i = 0; i < x.length; i++) {
      while (ptr + 1 < timesArr.length && timesArr[ptr + 1] <= x[i]) {
        ptr++;
        curVal = vcdValueToNumber(valsArr[ptr]);
      }
      projected[i] = curVal;
    }

    const digital: DigitalTrack = {
      times: timesArr,
      values: valsArr,
      width: def.width,
      scope: def.scope,
      radix: def.width > 1 ? 'hex' : 'bin',
    };

    channels.push({
      id: makeWaveformId('vcd', `${runLabel}:${def.fullPath}`),
      name: def.name,
      unit: def.width > 1 ? `bus[${def.width}]` : 'bit',
      kind: 'digital',
      values: projected,
      digital,
      group: def.scope || runLabel,
    });
  }

  return {
    id: makeWaveformId('ds', `${filename}:${x.length}`),
    name: filename,
    runLabel,
    format: 'vcd',
    x,
    xName: 'Time',
    xUnit: 's',
    channels,
    warnings,
  };
}

  return { header, line, finish };
}
