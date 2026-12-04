// npm run ui, area "hostile" (security.md §7 I1, L2; I2 seen from the page). S1a's hostile workspaces
// (fixtures/hostile.mjs, written to fixtures/out/hostile/) carry a minimal figure, which the workspace check fills
// from the defaults (F45, fixed in B3b); each hostile field is also tried on a complete workspace: the page's own
// autosave of the preset with the hostile case's figure fields and first trace laid over it. Each is opened on a
// fresh page through the Data tab. The page must not crash (canvas still there, the tool key still handled, no
// uncaught error); a workspace must be refused with a plain message or cleaned (the case's own `clean` test on the
// state the page autosaved; F30, fixed in B3b). Hostile archives are refused with a plain message (F34).

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, expect, section, skip } from './lib.mjs';
import { hostileWorkspaces } from './fixtures/hostile.mjs';
import { CANVAS, activeTool, autosaveText, closeArea, openArea, openFiles, readState, session, settle, waitFor } from './ui-lib.mjs';

/** Areas whose page and console errors are judged here, not by the session check (none since B3b). */
export const hostileErrorAreas = new Set();

async function alive(page) {
  try {
    const ok = await Promise.race([page.evaluate(() => 1), new Promise((r) => setTimeout(() => r(0), 5000))]);
    if (ok !== 1) return 'the page does not answer within 5 s';
    if (!(await page.locator(CANVAS).count())) return 'the canvas is gone (the page shows "Application error")';
    // A tool key, read from the rail (the autosave is skipped over 3.5 MB, so it cannot tell here).
    await page.evaluate(() => document.activeElement?.blur?.());
    const was = await activeTool(page);
    const key = was === 'pan' ? ['1', 'cursors'] : ['3', 'pan'];
    await page.keyboard.press(key[0]);
    const ok2 = await waitFor(page, async () => ((await activeTool(page)) === key[1] ? true : null), 5000);
    return ok2 ? '' : `the tool key ${key[0]} is no longer handled`;
  } catch (e) { return `threw ${String(e.message).split('\n')[0]}`; }
}

/**
 * Opens one file (a path, or `(autosaveText) => { name, buffer }` built from the fresh page's own autosave) and
 * records whether the page survived; returns `{ outcome, accepted, state }` for the caller's own judgement.
 */
async function openHostile(browser, base, label, input, finding) {
  const area = `hostile:${label}`;
  const { context, page } = await openArea(browser, base, area);
  try {
    const before = await readState(page);
    const file = typeof input === 'function'
      ? { mimeType: 'application/json', ...input(await autosaveText(page)) }
      : input;
    const r = await openFiles(page, [file], 30000);
    const outcome = !r.done ? 'no answer within 30 s' : r.done.ok ? 'accepted' : r.done.crashed ? 'accepted, then the page crashed' : `refused: ${r.done.error}`;
    const accepted = !!r.done && (r.done.ok || !!r.done.crashed);
    const state = r.done?.ok ? (await settle(page, before)).state : null;
    const errors = session.pageErrors.filter((e) => e.area === area).map((e) => `page error: ${e.text}`);
    const crash = [...errors, await alive(page)];
    expect(`${label}: the page does not crash (${finding})`, crash, outcome);
    return { outcome, accepted, state: state && state.savedAt !== before.savedAt ? state : null };
  } finally {
    await closeArea(area, context, page);
  }
}

/** The page's own complete workspace with the hostile case's figure fields and first trace laid over it. */
function complete(caseJson) {
  return (autosave) => {
    const w = JSON.parse(autosave);
    const h = JSON.parse(caseJson);
    w.figure = h.figure !== null && typeof h.figure === 'object' && !Array.isArray(h.figure) ? { ...w.figure, ...h.figure } : h.figure;
    const { id, datasetId, channelId, ...hostileTrace } = h.traces[0];
    void id; void datasetId; void channelId;
    w.traces[0] = { ...w.traces[0], ...hostileTrace };
    if (h.schema !== 'ysplot-v1') w.schema = h.schema;
    return { name: `${caseJson.length}.ysplot.json`, buffer: Buffer.from(JSON.stringify(w)) };
  };
}

export async function runHostile(browser, base) {
  section('hostile');
  const dir = join(OUT, 'hostile');
  if (!existsSync(dir)) { skip('hostile fixtures', 'fixtures/out/hostile missing: run npm run fixtures'); return; }

  // S1a's file as written: a valid schema with a minimal figure (no markers, spans, annotations, …).
  await openHostile(browser, base, 'hostile-colour.ysplot.json (minimal figure)', join(dir, 'hostile-colour.ysplot.json'), 'F45');

  for (const c of hostileWorkspaces()) {
    const label = `${c.name} (complete workspace)`;
    const r = await openHostile(browser, base, label, complete(c.json), 'F30');
    if (c.name === 'newer-schema') {
      expect(`I1 ${label}: refused with the newer-version message`, [r.accepted ? r.outcome : /newer version/.test(r.outcome) ? '' : `message: ${r.outcome}`], r.outcome);
      continue;
    }
    const problem = !r.accepted ? '' : r.state ? c.clean(r.state) : `${r.outcome} (the autosave did not show the loaded state)`;
    expect(`I1 ${label}: refused or cleaned on load (F30)`, [problem], r.outcome);
  }

  const trav = join(dir, 'traversal.npz');
  const t = await openHostile(browser, base, 'traversal.npz', trav, 'F34');
  expect('I2 traversal.npz (entry ../../evil/x.npy): refused with a plain message (F34)', [t.accepted ? t.outcome : /outside the archive/.test(t.outcome) ? '' : `message: ${t.outcome}`], t.outcome);
  // The bomb's limits are checked in Node (npm run check, I2); here only what the page does with it.
  const bomb = join(OUT, 'gen-npz-bomb.npz');
  if (existsSync(bomb)) {
    const b = await openHostile(browser, base, 'gen-npz-bomb.npz', bomb, 'F34');
    expect('I2 gen-npz-bomb.npz (claims 50 GB): refused with a plain message (F34)', [b.accepted ? b.outcome : /would unpack to more than/.test(b.outcome) ? '' : `message: ${b.outcome}`], b.outcome);
  }
}
