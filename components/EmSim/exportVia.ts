// The via's results for the Export tab when the Via tab's part is not in the page (BL734). The parts are tabs, each
// loaded when first shown, and the via is solved by the Via tab's part: with Export opened first (or by a link
// `…#export`) the Data group, the Touchstone file and the report had no via. Here the Export tab asks the page's own
// worker for the same job the Via tab runs (a full solve with the Via tab's defaults: 35 ps, 50 Ω, 401 frequencies), on
// a channel of its own, and feeds the result where the Via tab's part would (exportFeed's `viaRun`). It costs the
// first load nothing: this file is in the Export chunk, the worker and its client are the Trace section's, and none
// of the Via tab's part is loaded. Only while the Export tab is shown, and never once the Via tab's part is there
// (`viaTab`: it then solves and feeds, with the rise time and port the visitor chose). The plots' figures stay the Via
// tab's: they are drawn from what is shown there.

import { useEffect, useRef, useState } from 'react';

import type { StaticJob } from '../../lib/emsim/jobs';
import type { Setup } from '../../lib/emsim/setup';
import { viaIssues } from '../../lib/emsim/via';
import type { ViaModelResult } from '../../lib/emsim/viamodel';
import { feedExport, useExportFeed } from './exportFeed';
import { getClient } from './TraceSection';

/** A wait shorter than this shows nothing (CLAUDE.md, "Every wait is shown"). */
const SHOW_AFTER_MS = 150;

/** `waiting`: the solve has run for a moment and is not done; `why`: the reason there is no result, or ''. */
export function useExportVia(setup: Setup, shown: boolean): { waiting: boolean; why: string } {
  const { viaTab } = useExportFeed();
  const { stackup: s, trace: t, via: v } = setup;
  const [waiting, setWaiting] = useState(false);
  const [why, setWhy] = useState('');
  const fed = useRef<{ s: Setup['stackup']; t: Setup['trace']; v: Setup['via'] } | null>(null);
  useEffect(() => {
    if (viaTab) { fed.current = null; setWhy(''); return; }
    const f = fed.current;
    if (f && f.s === s && f.t === t && f.v === v) return; // this setup's result is in the feed
    // Another setup's result is not this one's: out at once, also while another tab is shown.
    if (f) { fed.current = null; feedExport({ viaRun: null }); }
    setWhy('');
    if (!shown) return;
    const errors = viaIssues(s, v).filter((x) => x.level === 'error');
    if (errors.length) { setWhy(errors[0].message); return; }
    let on = true;
    const timer = window.setTimeout(() => { if (on) setWaiting(true); }, SHOW_AFTER_MS);
    const done = () => { window.clearTimeout(timer); if (on) setWaiting(false); };
    const job: StaticJob = { kind: 'via', setup: { stackup: s, trace: t, via: v }, opt: { nf: 401 } };
    getClient()
      .then((c) => c.run<ViaModelResult>('via-export', job))
      .then((rr) => {
        done();
        if (!on || !rr) return;
        if (!rr.result.ok) { setWhy(rr.result.reason); return; }
        fed.current = { s, t, v };
        feedExport({ viaRun: rr.result });
      }, (e) => { done(); if (on) setWhy(e instanceof Error ? e.message : String(e)); });
    return () => { on = false; window.clearTimeout(timer); setWaiting(false); };
  }, [s, t, v, shown, viaTab]);
  return { waiting, why };
}
