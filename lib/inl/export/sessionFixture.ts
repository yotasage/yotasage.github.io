// Step E2a of docs/inl-dnl/milestones-7.md (test support, never imported by the page): a session object as the page
// holds it (components/Inl/useInlSession.ts `InlSession`), filled by the worker core in Node: the owner-like synthetic
// pair (A, B, accepted as a pair) and the core's ADC fixture logs (a sine histogram `adc-sine`, a stepped test `adc-in`
// with its code log `adc-code`), analysed with the settings the page would send (`settingsFor`). The Export tab's input
// builders (components/Inl/export/inputs/) are checked on it: every chart from the session, not the screen (D83).
import { adcFixtureParts } from '../adc/synth';
import { ownerPairSpec, synthPair } from '../synth';
import { InlCore } from '../worker/core';
import type { LogsPayload } from '../worker/protocol';
import type { AdcState } from '../../../components/Inl/adcRuns';
import { adcShownAll, type AdcShown } from '../../../components/Inl/adcView';
import { resultSources, type ResultSource } from '../../../components/Inl/resultSources';
import { EMPTY_STAGES, type StageEdit } from '../../../components/Inl/stageEdit';
import { EMPTY_EDIT, settingsFor, type InlEditState, type InlSession } from '../../../components/Inl/useInlSession';

export interface SessionFixture {
  x: InlSession;
  sources: ResultSource[];
  adc: AdcShown[];
}

export interface FixtureOptions {
  /** The joint drift model chosen (its corrected table shown, the pooled one the faint comparison). */
  drift?: boolean;
  /** Stage settings over the empty ones (the bars, the limits, the line). */
  stages?: Partial<StageEdit>;
}

const memo = new Map<string, Promise<SessionFixture>>();

/** The session, built once per set of options. */
export function sessionFixture(o: FixtureOptions = {}): Promise<SessionFixture> {
  const key = JSON.stringify(o);
  let p = memo.get(key);
  if (!p) memo.set(key, (p = build(o)));
  return p;
}

async function build(o: FixtureOptions): Promise<SessionFixture> {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  const files = [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
  const core = new InlCore({ budgetMs: Infinity });
  const dac = await core.open(files);
  const [la, lb] = dac.logs;
  const logs: LogsPayload = core.addParts(adcFixtureParts());
  const id = (name: string) => logs.logs.find((l) => l.name === name)!.id;
  const sine = id('adc-sine');
  const input = id('adc-in');
  const code = id('adc-code');
  const stages: StageEdit = { ...EMPTY_STAGES, ...o.stages, ...(o.drift ? { drift: { use: true, offsetDegree: null, gainDegree: null } } : {}) };
  const edit: InlEditState = {
    ...EMPTY_EDIT,
    pairs: [{ p: la.id, n: lb.id }],
    stages,
    links: { [input]: { reference: null, codeLog: code, auxiliary: null } },
    adc: { [sine]: { mode: 'adc-histogram', input: null }, [input]: { mode: 'adc-stepped', input: null } },
  } as InlEditState;
  const { settings, pairKey, candidate } = settingsFor(edit, logs.logs, new Set([sine, input]));
  const result = await core.analyse(settings);
  const ask = (log: string, s: object): ReturnType<InlCore['adc']> => core.adc({ log, settings: s } as never);
  const adc: AdcState = {
    ids: [sine, input],
    logs: {
      [sine]: { payload: ask(sine, {}), error: null, mode: 'adc-histogram', typed: false },
      [input]: { payload: ask(input, { codes: { log: code, clock: null } }), error: null, mode: 'adc-stepped', typed: true },
    },
  };
  const x = {
    phase: 'ready', logs, result, busy: false, error: null, cancelled: false, adc, noDac: false, host: 'page', edit, view: edit, pairKey, candidate,
    undoLabel: null, redoLabel: null,
  } as unknown as InlSession;
  return { x, sources: resultSources(x), adc: adcShownAll(x) };
}
