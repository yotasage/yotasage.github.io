// The end of a page script: its count of rows in the form ui.mjs reads, and exit code 1 when a row failed or when the
// script checked fewer rows than it declares (it ended early, or a loop ran over nothing). A script that stops at a
// thrown error never gets here and fails by its exit code; ui.mjs also fails a script that exits 0 without its count.
// Rows added: raise `declared` in the script. Rows removed on purpose: lower it, and say why in the commit.

/** Prints `<name>: N passed, M failed` (recheck.mjs reads it) and `ROWS <name> passed=… failed=… skipped=… declared=…`, then exits. */
export function finish(name, { pass, fails, skipped = 0, declared, note = '' }) {
  const failed = fails.length, ran = pass + failed + skipped;
  console.log(`${name}: ${pass} passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ''}${note}`);
  for (const f of fails) console.log(`FAILED ${f}`);
  const short = ran < declared;
  if (short) console.log(`FAILED ${name} checked ${ran} rows, fewer than the ${declared} it declares: it ended early, or a part of it ran over nothing`);
  else if (ran > declared) console.log(`${name} checked ${ran} rows, more than the ${declared} it declares: raise the number in the script`);
  console.log(`ROWS ${name} passed=${pass} failed=${failed} skipped=${skipped} declared=${declared}`);
  process.exit(failed || short ? 1 : 0);
}

/** A script's output read by the runner: its ROWS line, or the older `N passed, M failed` line of a script without one. */
export function readRows(text) {
  const m = [...text.matchAll(/^ROWS (\S+) passed=(\d+) failed=(\d+) skipped=(\d+) declared=(\d+)\s*$/gm)].pop();
  if (m) return { passed: Number(m[2]), failed: Number(m[3]), skipped: Number(m[4]), declared: Number(m[5]) };
  const o = [...text.matchAll(/(\d+) passed, (\d+) failed/g)].pop();
  if (o) return { passed: Number(o[1]), failed: Number(o[2]), skipped: 0, declared: null };
  const a = [...text.matchAll(/all (\d+) checks passed/g)].pop();
  if (a) return { passed: Number(a[1]), failed: 0, skipped: 0, declared: null };
  const f = [...text.matchAll(/^FAILED (\d+) of (\d+):/gm)].pop();
  if (f) return { passed: Number(f[2]) - Number(f[1]), failed: Number(f[1]), skipped: 0, declared: null };
  return null;
}
