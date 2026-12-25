// Counting: every check is passed, failed or skipped (with its reason), one summary line ends the run, and the exit
// code is 1 when a check failed, when none ran, or when fewer ran than the harness expects. A failure says how to
// run that check alone. Each run adds its line to the results list (results.mjs).

import { relative } from 'node:path';
import { ROOT, stopAll } from './cleanup.mjs';
import { appendResult, loadSample, run } from './results.mjs';
import { pauses } from './wait.mjs';

const first = (e) => String(e?.message ?? e).split('\n')[0];

/**
 * A run of the harness `tool` (the name in the results list, such as 'site-routes').
 *  - `alone(name)`: the command that runs the check `name` by itself; shown under each failure.
 *  - `expect`: the least number of checks that must run (passed or failed; a skip is not a check that ran).
 *  - `quiet`: print failures and skips only, for harnesses with hundreds of checks.
 */
export function harness(tool, { alone = null, expect = 0, quiet = false } = {}) {
  const t0 = performance.now();
  const rows = [];
  const script = process.argv[1] ? relative(ROOT, process.argv[1]).replace(/\\/g, '/') : tool;
  const args = process.argv.slice(2).join(' ');
  const how = (name) => (typeof alone === 'function' ? alone(name) : alone) ?? `node ${script}${args ? ` ${args}` : ''} (the whole run: this harness gave no way to run one check)`;
  loadSample();
  let ended = null;

  const h = {
    /** A check that ran: `ok` truthy is passed. `detail` is shown beside a pass and under a failure (one line each). */
    check(name, ok, detail = '') {
      const lines = (Array.isArray(detail) ? detail : String(detail ?? '').split('\n')).map((l) => String(l).trim()).filter(Boolean);
      rows.push({ name, status: ok ? 'passed' : 'failed', lines });
      if (ok) { if (!quiet) console.log(`ok    ${name}${lines.length ? `  ${lines.join('; ')}` : ''}`); }
      else {
        console.log(`FAIL  ${name}`);
        for (const l of lines) console.log(`        ${l}`);
        console.log(`        alone: ${how(name)}`);
      }
      return !!ok;
    },
    /** A check that did not run, and why. It is never counted as passed. */
    skip(name, why) {
      if (typeof why !== 'string' || !why.trim()) throw new Error(`skip('${name}'): say why`);
      rows.push({ name, status: 'skipped', lines: [why] });
      console.log(`skip  ${name}  (${why})`);
    },
    /** Runs `fn`; passed when it returns (a text it returns is the detail), failed with the error's first line when it throws. */
    async guard(name, fn) {
      try { const detail = await fn(); return h.check(name, true, typeof detail === 'string' ? detail : ''); } catch (e) { return h.check(name, false, first(e)); }
    },
    counts() {
      const n = (s) => rows.filter((r) => r.status === s).length;
      return { passed: n('passed'), failed: n('failed'), skipped: n('skipped') };
    },
    /**
     * Prints the summary, adds the results line and returns the exit code. `expect` here replaces the one given at
     * the start (when the count is known only once the run has listed its work).
     */
    done({ expect: least = expect } = {}) {
      return (ended ??= (async () => {
        const { passed, failed, skipped } = h.counts();
        const ran = passed + failed;
        const seconds = +((performance.now() - t0) / 1000).toFixed(1);
        const short = ran === 0 ? 'no check ran' : ran < least ? `only ${ran} checks ran, at least ${least} expected` : '';
        const line = await appendResult({
          tool, args, passed, failed, skipped, seconds,
          failedNames: rows.filter((r) => r.status === 'failed').map((r) => r.name),
          skippedNames: rows.filter((r) => r.status === 'skipped').map((r) => r.name),
        });
        const about = [run.browser, line?.load != null ? `PC load ${Math.round(line.load * 100)} %` : '', pauses.count ? `${pauses.count} deliberate pause${pauses.count === 1 ? '' : 's'}, ${(pauses.ms / 1000).toFixed(1)} s` : ''].filter(Boolean).join(', ');
        console.log(`\n${tool}: ${passed} passed, ${failed} failed, ${skipped} skipped in ${seconds} s${about ? ` (${about})` : ''}`);
        for (const r of rows.filter((x) => x.status === 'failed')) console.log(`  FAILED ${r.name}${r.lines.length ? `: ${r.lines[0].slice(0, 200)}` : ''}\n         alone: ${how(r.name)}`);
        if (short) console.log(`  FAILED ${short}`);
        return failed > 0 || short ? 1 : 0;
      })());
    },
    /** `done()`, then ends everything the kit started, then leaves the process with the exit code. */
    async exit(options) {
      const code = await h.done(options);
      const left = await stopAll();
      for (const l of left) console.log(`  not stopped cleanly: ${l}`);
      process.exit(code || (left.length ? 1 : 0));
    },
  };
  return h;
}
