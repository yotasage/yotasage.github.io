// The receiver stand-in's tokens and sessions (protocol.md §7–§8, D94): every change is a record in the store's
// fsynced append-only log (files.log) before the receiver acts on it, so the log is the point of commit; state.json
// is a snapshot of it for people to read, rewritten after the fact with the rename retry on timers, never waited on.
// Records (one line each; keys are derived keys, never a token or S):
//   T <tokenKey> <kind> <run> <made>   a token made          V <tokenKey>   revoked (its sessions end)
//   A <tokenKey>                        a kind A token spent (compaction only; live, M of a kind A token spends it)
//   P <sid> <tokenKey> <resumeKey> <made>   a pending session, before WELCOME (replaces the token's pending one)
//   M <sid>   the commit, before COMMITTED (ends the token's other committed session; spends a kind A token)
//   E <sid>   a session's end (BYE stop or end, a pending session expired)
// Memory changes only after its record is durable, so a compaction (which writes memory) never writes a change that
// was not committed. A record that cannot be written throws: the caller sends nothing that states it (1013).

import fs from 'node:fs';

export function makeState({ say, crash, writeAtomicAsync, file }) {
  const tokens = new Map(); // key -> { kind, run, made, spent, revoked }
  const sessions = new Map(); // sid -> { token, resumeKey, committed, made }
  let store = null;
  let sawRecords = false;

  // ---- replay (start-up), the same rules as the live changes below
  function apply(p) {
    const [r, a] = p;
    const num = (v) => Number.isSafeInteger(Number(v));
    if (r === 'T' && p.length === 5 && !tokens.has(a) && 'ABC'.includes(p[2]) && p[2].length === 1 && num(p[4])) tokens.set(a, { kind: p[2], run: p[3], made: Number(p[4]), spent: false, revoked: false });
    else if (r === 'V' && p.length === 2 && tokens.has(a)) {
      tokens.get(a).revoked = true;
      for (const [id, s] of sessions) if (s.token === a) sessions.delete(id);
    } else if (r === 'A' && p.length === 2 && tokens.has(a)) tokens.get(a).spent = true;
    // a revoked token gets no session (a spent one keeps its committed session: a compaction writes it after A)
    else if (r === 'P' && p.length === 5 && tokens.has(p[2]) && !tokens.get(p[2]).revoked && num(p[4])) {
      for (const [id, s] of sessions) if (s.token === p[2] && !s.committed) sessions.delete(id);
      sessions.set(a, { token: p[2], resumeKey: p[3], committed: false, made: Number(p[4]) });
    } else if (r === 'M' && p.length === 2 && sessions.has(a)) {
      const s = sessions.get(a);
      for (const [id, o] of sessions) if (id !== a && o.token === s.token && o.committed) sessions.delete(id);
      s.committed = true;
      if (tokens.get(s.token).kind === 'A') tokens.get(s.token).spent = true;
    } else if (r === 'E' && p.length === 2) sessions.delete(a);
    else return;
    sawRecords = true;
  }
  function lines() {
    const out = [];
    for (const [k, t] of tokens) {
      out.push(`T ${k} ${t.kind} ${t.run} ${t.made}`);
      if (t.spent) out.push(`A ${k}`);
      if (t.revoked) out.push(`V ${k}`);
    }
    // committed first: a P replaces only an uncommitted session of its token
    const all = [...sessions].sort((x, y) => Number(y[1].committed) - Number(x[1].committed));
    for (const [id, s] of all) {
      out.push(`P ${id} ${s.token} ${s.resumeKey} ${s.made}`);
      if (s.committed) out.push(`M ${id}`);
    }
    return out;
  }

  // ---- the snapshot: coalesced, after the fact
  let snapBusy = false;
  let snapAgain = false;
  async function snapshot() {
    if (snapBusy) return void (snapAgain = true);
    snapBusy = true;
    try {
      do {
        snapAgain = false;
        const text = JSON.stringify({ v: 2, note: 'a snapshot of files.log, which start-up reads', segment: store.seg, tokens: Object.fromEntries(tokens), sessions: Object.fromEntries(sessions) });
        await writeAtomicAsync(file, text);
      } while (snapAgain);
    } catch (e) {
      say({ ev: 'snapshot-failed', code: e.code }, `state.json not rewritten (${e.message}); the log holds the state`);
    } finally {
      snapBusy = false;
    }
  }
  const changed = () => setImmediate(() => snapshot().catch(() => {}));

  // ---- live changes: record (crash points before and after its fsync), then memory
  function record(point, recs, then) {
    crash(point + '-before');
    try {
      store.logRecords(recs, () => {
        crash(point);
        then();
        changed();
      });
    } catch (e) {
      const err = new Error('log not written: ' + e.message);
      err.code = 'ELOG'; // the caller closes with 1013 and states nothing
      throw err;
    }
  }
  return {
    tokens,
    sessions,
    apply,
    lines,
    attach(s) {
      store = s;
    },
    // An older folder (state.json before D94, or a log that lost its state records): its tokens and sessions are put
    // into memory before the store's first compaction (openStore's beforeCompact), which writes them into the log in
    // one atomic rewrite. old: the parsed state.json, or null. Returns their records, for an append when that
    // compaction was refused.
    migrate(old) {
      if (sawRecords || !old) return [];
      for (const [k, t] of Object.entries(old.tokens || {}))
        if (/^[0-9a-f]{64}$/.test(k) && 'ABC'.includes(t.kind) && t.kind.length === 1) tokens.set(k, { kind: t.kind, run: String(t.run), made: Number(t.made) || 0, spent: !!t.spent, revoked: !!t.revoked });
      for (const [id, x] of Object.entries(old.sessions || {}))
        if (tokens.has(x.token) && !tokens.get(x.token).revoked) sessions.set(id, { token: x.token, resumeKey: x.resumeKey, committed: !!x.committed, made: Number(x.made) || 0 });
      const recs = lines();
      if (recs.length) say({ ev: 'migrated', records: recs.length }, `state.json's tokens and sessions moved into the log (${recs.length} records)`);
      return recs;
    },
    appendMigrated(recs) {
      if (recs.length) store.logRecords(recs, () => {});
    },
    addTokens(list) {
      const recs = list.filter((t) => !tokens.has(t.key)).map((t) => `T ${t.key} ${t.kind} ${t.run} ${Date.now()}`);
      if (!recs.length) return;
      record('tokens', recs, () => recs.forEach((r) => apply(r.split(' '))));
    },
    // A new pending session (before WELCOME); returns the pending sessions it replaced.
    pending(id, token, resumeKey) {
      const replaced = [...sessions].filter(([, s]) => s.token === token && !s.committed).map(([sid]) => sid);
      const p = ['P', id, token, resumeKey, String(Date.now())];
      record('pending', [p.join(' ')], () => apply(p));
      return replaced;
    },
    // The commit (before COMMITTED); returns the committed sessions it ended.
    commit(id) {
      const s = sessions.get(id);
      const ended = [...sessions].filter(([sid, o]) => sid !== id && o.token === s.token && o.committed).map(([sid]) => sid);
      record('commit', [`M ${id}`], () => apply(['M', id]));
      return ended;
    },
    end(ids, point = 'end') {
      const live = ids.filter((id) => sessions.has(id));
      if (!live.length) return;
      record(point, live.map((id) => `E ${id}`), () => live.forEach((id) => apply(['E', id])));
    },
    // Revocation is fail-closed: reported done only once its record is durable. Returns the sessions it ended.
    revoke(key) {
      const t = tokens.get(key);
      if (!t || t.revoked) return [];
      const ended = [...sessions].filter(([, s]) => s.token === key).map(([sid]) => sid);
      record('revoke', [`V ${key}`], () => apply(['V', key]));
      return ended;
    },
    snapshot: changed,
    dead: (t) => t.spent || t.revoked,
  };
}
