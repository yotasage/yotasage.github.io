// Via structures: the presets are valid on every preset stackup, stubs and backdrill lengths, and every kind of
// mistake is found. BL142: no preset's feed runs over a return via; `feedsOverReturns` against a count of sampled
// points of each feed's rectangle inside a return via's drill (random vias), and `viaIssues` warns of each.

import * as S0 from '../../../lib/emsim/stackup.ts';
import * as P0 from '../../../lib/emsim/presets.ts';
import * as V0 from '../../../lib/emsim/via.ts';

const S = S0.default ?? S0;
const P = P0.default ?? P0;
const V = V0.default ?? V0;

const clone = (x) => JSON.parse(JSON.stringify(x));
const codes = (s, v) => V.viaIssues(s, v).filter((i) => i.level === 'error').map((i) => i.code);

// A feed's copper as the drawings put it (scene3d.ts: from the barrel's centre to pad radius + length along the angle,
// a pair's feed that points at the other via mirrored in y), sampled every `h` mm: the (feed, barrel, return) whose
// drill holds a sample. Independent of feedsOverReturns (points in circles, no closest-point formula).
function sampled(v, w, h = 0.004) {
  const out = new Set();
  const B = v.pitch ? [[0, 0], [0, v.pitch.v]] : [[0, 0]];
  v.feeds.forEach((f, fi) => {
    const a = (f.angle * Math.PI) / 180, pad = v.pads.find((p) => p.layer === f.layer);
    const t1 = Math.max(pad && pad.d ? pad.d.v / 2 : 0, v.drill.v / 2) + f.length.v;
    B.forEach(([bx, by], k) => {
      const dx = Math.cos(a);
      let dy = Math.sin(a);
      const o = B[1 - k];
      if (o && dx * (o[0] - bx) + dy * (o[1] - by) > 1e-9) dy = -dy;
      const nu = Math.max(1, Math.ceil(w / h));
      for (let i = 0; i <= Math.ceil(t1 / h); i++) for (let j = 0; j <= nu; j++) {
        const tt = Math.min(t1, i * h), u = w * (j / nu - 0.5);
        const x = bx + dx * tt - dy * u, y = by + dy * tt + dx * u;
        v.returns.forEach((r, ri) => { if (Math.hypot(x - r.x.v, y - r.y.v) < r.drill.v / 2) out.add(`${fi}/${v.pitch ? (k ? 'B' : 'A') : ''}/${ri}`); });
      }
    });
  });
  return [...out].sort();
}
const keys = (over) => over.map((o) => `${o.feed}/${o.barrel}/${o.ret}`).sort();

// BL142: feeds over return vias.
function checkFeeds(t) {
  const s = P.presetStackup('JLC061611-3313A');
  const single = V.presetVia('single', s), pair = V.presetVia('pair', s);
  const turned = (v, a0, a1) => ({ ...v, feeds: [{ ...v.feeds[0], angle: a0 }, { ...v.feeds[1], angle: a1 }] });
  const warned = (v, w) => V.viaIssues(s, v, w).filter((i) => i.code === 'feed-over-return');
  // the pair preset as it was before BL142: its feeds along ±y, the B barrel's flipped away from A, over returns 3 and 6
  const old = turned(pair, 270, 90);
  const names = (v, w) => V.feedsOverReturns(v, w).map((o) => `${o.side}${o.barrel ? ` ${o.barrel}` : ''}>${o.ret + 1}`).join(' ');
  t.eq(names(old, 0.11), 'entry A>3 entry B>6 exit A>3 exit B>6', 'the pair with its feeds along ±y: all four over return vias 3 and 6');
  t.eq(names(old, 0), 'entry A>3 entry B>6 exit A>3 exit B>6', 'the same by the feeds\' centre lines alone');
  const wo = warned(old, 0.11);
  t.ok(wo.length === 4 && wo.every((i) => i.level === 'warn' && i.where.startsWith('feed ')), () => `viaIssues warns of each of the four (${JSON.stringify(wo)})`);
  t.eq(wo[0]?.message, V.feedOverReturnText('entry A', 3), 'the warning names the feed and the return via');
  t.ok(wo[0]?.message.startsWith('The entry A feed runs over return via 3, which joins it to the planes'), () => `the warning's words (${wo[0]?.message})`);
  t.ok(!V.viaIssues(s, old, 0.11).some((i) => i.level === 'error'), 'a feed over a return via is a warning, never an error');
  t.eq(warned(pair, 0.11).length, 0, 'the pair preset: no such warning');
  // the trace's width counts: the pair's returns 2 and 5 are 0.37 mm from the L1 feeds' centre lines, 1 and 4 from L6's
  t.eq(names(pair, 0.72), '', 'the pair preset with a 0.72 mm trace: still clear');
  t.eq(names(pair, 0.76), 'entry A>2 entry B>5 exit A>1 exit B>4', 'the pair preset with a 0.76 mm trace: the feeds touch the returns beside them');
  // the feed's length counts: the single via's return 1 is at (0, 0.8), drill 0.3; a feed at 90° ends at 0.3 + length
  const up = (len) => { const v = turned(single, 90, 0); v.feeds[0] = { ...v.feeds[0], length: S.val(len) }; return v; };
  t.eq(names(up(0.34), 0.1377), '', 'a feed that ends 0.01 mm short of a return via: clear');
  t.eq(names(up(0.36), 0.1377), 'entry>1', 'a feed 0.02 mm longer: over it');
  t.eq(warned(up(2), 0.1377).length, 1, 'viaIssues warns of the single via\'s feed turned over return via 1');
  t.eq(names(turned(single, 45, 0), 0.1377), '', 'a feed at 45° passes between the returns');
  // a pair's feed that points at the other via leaves mirrored: 90° from A runs to −y (over return 3), from B to +y
  t.eq(names(turned(pair, 90, 0), 0.11), 'entry A>3 entry B>6', 'a pair\'s feed at 90°: A\'s leaves mirrored, as the 3D view draws it');
  // what it ignores: a feed on a layer the via does not connect, without a length or a direction
  const bad = clone(old);
  bad.feeds[0].layer = 'L3'; bad.feeds[1].length = S.val(0);
  t.eq(names(bad, 0.11), '', 'feeds on another layer or without a length are left to their own errors');
  // against sampling, on random vias (angles of every kind, returns anywhere outside the pads)
  let seed = 142;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let hits = 0, near = 0, wrong = [];
  for (let n = 0; n < 400; n++) {
    const v = clone(rnd() < 0.5 ? single : pair);
    const w = [0, 0.11, 0.2, 0.4][Math.floor(rnd() * 4)];
    v.feeds = v.feeds.map((f) => ({ ...f, angle: rnd() < 0.4 ? 90 * Math.floor(rnd() * 4) : Math.round(rnd() * 3600) / 10, length: S.val(0.2 + 2.5 * rnd()) }));
    v.returns = v.returns.map((r) => { const a = 2 * Math.PI * rnd(), d = 0.75 + 1.2 * rnd(), c = v.pitch && rnd() < 0.5 ? v.pitch.v : 0; return { ...r, x: S.val(d * Math.cos(a)), y: S.val(c + d * Math.sin(a)), drill: S.val(0.15 + 0.3 * rnd()) }; });
    // a return whose edge is within the sampling step of a feed's edge is left out (the sample count cannot tell)
    const a = keys(V.feedsOverReturns(v, w)), lo = keys(V.feedsOverReturns({ ...v, returns: v.returns.map((r) => ({ ...r, drill: S.val(Math.max(1e-6, r.drill.v - 0.02)) })) }, w)), hi = keys(V.feedsOverReturns({ ...v, returns: v.returns.map((r) => ({ ...r, drill: S.val(r.drill.v + 0.02) })) }, w));
    if (lo.join() !== hi.join()) { near += 1; continue; }
    const b = sampled(v, w);
    hits += a.length;
    if (a.join() !== b.join()) wrong.push(`${n}: ${a.join(' ')} against ${b.join(' ')}`);
  }
  t.ok(wrong.length === 0 && hits >= 100, () => `feedsOverReturns against sampled copper on 400 random vias: ${wrong.length} differ (${wrong.slice(0, 3).join('; ')}), ${hits} crossings`);
  t.note(`feeds over return vias (BL142): ${hits} crossings on ${400 - near} random vias equal to sampling every 4 µm (${near} with an edge within 10 µm of touching left out)`);
}

export function run(t) {
  for (const id of P.PRESET_IDS) {
    const s = P.presetStackup(id);
    for (const kind of V.VIA_PRESETS) {
      const v = V.presetVia(kind, s);
      const issues = V.viaIssues(s, v);
      t.ok(!issues.some((i) => i.level === 'error'), () => `${id} ${kind}: ${JSON.stringify(issues)}`);
      const st = V.viaStubs(s, v);
      t.ok(st.top === 0 && st.bottom === 0, `${id} ${kind}: a through via from top to bottom has no stub`);
      t.ok(V.sameVia(v, clone(v)), `${id} ${kind}: sameVia on a copy`);
      // BL142: a preset's feeds run between its return vias, for any trace up to the widest pad's width (0.6 mm)
      for (const w of [0, 0.11, 0.1377, 0.6]) {
        const over = V.feedsOverReturns(v, w), n = sampled(v, w).length;
        t.ok(over.length === 0 && n === 0, () => `${id} ${kind}: no feed ${w} mm wide over a return via (${JSON.stringify(over)}; ${n} by sampling)`);
      }
      t.ok(!issues.some((i) => i.code === 'feed-over-return') && !V.viaIssues(s, v, 0.6).some((i) => i.code === 'feed-over-return'), `${id} ${kind}: viaIssues has no feed over a return via`);
    }
  }
  checkFeeds(t);
  const s = P.presetStackup('JLC061611-3313A');
  const z = S.stackZ(s);
  const idx = (id) => s.layers.findIndex((l) => l.id === id);
  // The carrier's via: L1 to L6, antipad Ø1.8 on L2 and L5, return vias 0.8 away (C44).
  const single = V.presetVia('single', s);
  t.ok(single.planes.join() === 'L2,L5' && single.antipads.every((a) => a.d.v === 1.8), 'C44: antipads Ø1.8 on L2 and L5');
  const pair = V.presetVia('pair', s);
  t.ok(pair.pitch.v === 0.7 && pair.returns.length === 6 && pair.pads.filter((p) => p.d).length === 2, 'C45: pitch 0.7, six return vias, pads only on the signal layers');
  // Stub: L1 to L3 through the whole board leaves the barrel from L3 down to L6.
  const stub = clone(single);
  stub.exit = 'L3';
  stub.feeds[1].layer = 'L3';
  t.ok(codes(s, stub).length === 0, () => `L1–L3 via: ${JSON.stringify(V.viaIssues(s, stub))}`);
  const want = z[idx('L3') + 1] - z[idx('L6') + 1];
  t.near(V.viaStubs(s, stub).bottom, want, 'stub below L3');
  // Backdrill from the bottom, 0.3 mm deep from the bottom of the stack: the stub shrinks by 0.3 less the mask.
  stub.backdrill = { side: 'bottom', depth: S.val(0.3), d: S.val(0.5) };
  t.ok(codes(s, stub).length === 0, 'backdrill is valid');
  t.near(V.viaStubs(s, stub).bottom, want - (0.3 - z[idx('L6') + 1]), 'stub after backdrill');
  stub.backdrill.depth = S.val(1.4);
  t.ok(codes(s, stub).includes('backdrill'), 'a backdrill into the signal layer is refused');
  // Mistakes.
  const m = (f) => { const v = clone(single); f(v); return codes(s, v); };
  t.ok(m((v) => { v.plating = S.val(0.2); }).includes('range'), 'plating that closes the hole');
  t.ok(m((v) => { v.antipads[0].d = S.val(0.5); }).includes('antipad'), 'antipad smaller than the pad');
  t.ok(m((v) => { v.antipads = []; }).includes('antipad'), 'a plane passed without an antipad');
  t.ok(m((v) => { v.returns[0].y = S.val(0.4); }).includes('return'), 'a return via over the signal via');
  t.ok(m((v) => { v.feeds[0].layer = 'L3'; }).includes('feed'), 'a feed on a layer the via does not connect');
  t.ok(m((v) => { v.entry = 'L2'; }).includes('plane'), 'a plane as signal layer');
  t.ok(m((v) => { v.pads[0].d = null; }).includes('pad'), 'no pad on the entry layer');
  t.ok(m((v) => { v.entry = 'D1'; }).includes('layer'), 'a dielectric as entry');
  t.ok(m((v) => { v.antipads[0].shape = 'oblong'; }).includes('antipad'), 'an oblong antipad on a single via');
  const p2 = clone(pair);
  p2.pitch = S.val(0.45);
  t.ok(codes(s, p2).includes('pitch'), 'pair pads that overlap');
  const near = clone(single);
  near.returns[0].y = S.val(0.75);
  t.ok(V.viaIssues(s, near).some((i) => i.code === 'return' && i.level === 'warn'), 'an antipad that cuts into a return via is a warning');
}
