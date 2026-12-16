// What a downloaded log must look like, checked with a few patterns of this file's own: nothing is imported from
// the site, so a mistake in the site's writer is not repeated here. The shapes are the instruments' own log files
// (docs/bench/hmc8012.md and notes-B1a-R0.md section 3).

const TIME = /^(\d\d):(\d\d):(\d\d):(\d\d\d)$/;
const NUMBER = /^[-+]?\d+(\.\d+)?(E[-+]?\d+)?$/;

const lines = (text) => {
  const all = text.split('\r\n');
  return { all, endsWhole: all[all.length - 1] === '', bareLf: all.some((l) => l.includes('\n')) };
};

const tod = (m) => ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]);

/** Times of day in order; a fall of more than 12 h is the next day. Returns the first index that is not later. */
function firstNotIncreasing(times) {
  let day = 0;
  let last = -1;
  for (let i = 0; i < times.length; i++) {
    let t = times[i] + day;
    if (last >= 0 && t < last - 43_200_000) {
      day += 86_400_000;
      t += 86_400_000;
    }
    if (t <= last) return i;
    last = t;
  }
  return -1;
}

/** An HMC8012 log: `{ ok, why, rows, settings, firstTime, lastTime }`. */
export function checkMeterFile(text) {
  const { all, endsWhole, bareLf } = lines(text);
  const fail = (why) => ({ ok: false, why, rows: 0, settings: 0 });
  if (bareLf) return fail('a line ends in LF without CR');
  if (!endsWhole) return fail('the last line is not ended');
  const column = all.findIndex((l) => /^"[^"\[]+\[[^\]]*\];Flag;Timestamp";?$/.test(l));
  if (column < 0) return fail('no column line "<name>[<unit>];Flag;Timestamp"');
  const head = all.slice(0, column);
  if (!head.some((l) => /^"Date:";\s*\d{4}-\d\d-\d\d/.test(l))) return fail('no "Date:" line');
  if (!head.some((l) => /^"Start Time:";\s*\d\d:\d\d:\d\d/.test(l))) return fail('no "Start Time:" line');
  const settings = head.filter((l) => l.startsWith('#')).length;
  if (settings === 0) return fail('no # settings line');
  const rows = all.slice(column + 1, -1);
  const times = [];
  for (let i = 0; i < rows.length; i++) {
    const f = rows[i].replace(/;$/, '').split(';');
    const m = f.length === 3 ? TIME.exec(f[2]) : null;
    if (m === null || !NUMBER.test(f[0]) || !/^(|Overrange|Invalid)$/.test(f[1])) return fail(`row ${i + 1} is not value;flag;hh:mm:ss:mmm: ${rows[i]}`);
    times.push(tod(m));
  }
  const bad = firstNotIncreasing(times);
  if (bad >= 0) return fail(`the time of row ${bad + 1} is not later than the row before: ${rows[bad]}`);
  return { ok: true, why: '', rows: rows.length, settings, firstTime: rows[0]?.split(';')[2] ?? '', lastTime: rows[rows.length - 1]?.split(';')[2] ?? '', times };
}

/** An HMC8042 log: `#Device;HMC8042`, `#` lines, `U1[V];I1[A];U2[V];I2[A];Timestamp`, rows with an off channel blank. */
export function checkSupplyFile(text) {
  const { all, endsWhole, bareLf } = lines(text);
  const fail = (why) => ({ ok: false, why, rows: 0, settings: 0 });
  if (bareLf) return fail('a line ends in LF without CR');
  if (!endsWhole) return fail('the last line is not ended');
  if (all[0] !== '#Device;HMC8042') return fail(`the first line is not #Device;HMC8042: ${all[0]}`);
  const column = all.indexOf('U1[V];I1[A];U2[V];I2[A];Timestamp');
  if (column < 0) return fail('no column line U1[V];I1[A];U2[V];I2[A];Timestamp');
  const settings = all.slice(0, column).filter((l) => l.startsWith('#')).length;
  const rows = all.slice(column + 1, -1);
  const times = [];
  for (let i = 0; i < rows.length; i++) {
    const f = rows[i].split(';');
    const m = f.length === 5 ? TIME.exec(f[4]) : null;
    if (m === null || !f.slice(0, 4).every((v) => v === '' || NUMBER.test(v))) return fail(`row ${i + 1} is not U1;I1;U2;I2;hh:mm:ss:mmm: ${rows[i]}`);
    times.push(tod(m));
  }
  const bad = firstNotIncreasing(times);
  if (bad >= 0) return fail(`the time of row ${bad + 1} is not later than the row before: ${rows[bad]}`);
  return { ok: true, why: '', rows: rows.length, settings, times };
}

/** The largest step between two rows, in ms (0 with fewer than two rows). */
export function largestGap(times) {
  let gap = 0;
  for (let i = 1; i < times.length; i++) gap = Math.max(gap, (times[i] - times[i - 1] + 86_400_000) % 86_400_000);
  return gap;
}
