// Which regular expressions cannot run away (BL856): those whose work on a line has a small fixed limit whatever the line
// holds, so a page may run them itself. A search tries the pattern from every place of the line; from one place it can go
// at most as many ways as the pattern has choices, each at most as many characters as the pattern has steps. Both are
// finite, and counted here, when the pattern has only single characters (also classes, \d, `.`, anchors), groups, choices
// (`a|b`), `?` and counted repeats (`{9}`, `{1,3}`). Everything else counts as able to run away: `*`, `+`, `{2,}`,
// lookaround, backreferences, and whatever this small reader does not know.

/** Most ways × steps from one place of the line: a plain text of the longest length allowed has as many. */
const MOST = 1024;

/** One character: itself, an escape of one, a class; and the anchors. */
const ONE = /[^\\()[\]{}*+?|]|\\(?:[bBdDwWsStnrfv]|[^0-9A-Za-z])|\[\^?(?:[^\\\]]|\\[\s\S])+\]/y;
const OPEN = /\((?:\?:|\?<[A-Za-z_$][\w$]*>)?(?!\?)/y;
const TIMES = /\{(\d{1,4})(?:,(\d{1,4}))?\}/y;

interface Cost {
  ways: number;
  steps: number;
}

/** True when the pattern (valid, without the `u` or `v` flag) cannot take long on any line. */
export function cannotRunAway(pattern: string): boolean {
  let at = 0;
  const take = (re: RegExp): RegExpExecArray | null => {
    re.lastIndex = at;
    const m = re.exec(pattern);
    if (m) at = re.lastIndex;
    return m;
  };
  const choice = (): Cost | null => {
    let ways = 0, steps = 0;
    for (;;) {
      const s = sequence();
      if (!s) return null;
      ways += s.ways;
      steps = Math.max(steps, s.steps);
      if (pattern[at] !== '|') return { ways, steps };
      at++;
    }
  };
  const sequence = (): Cost | null => {
    let ways = 1, steps = 0;
    while (at < pattern.length && pattern[at] !== '|' && pattern[at] !== ')') {
      let one: Cost | null = { ways: 1, steps: 1 };
      if (take(OPEN)) {
        one = choice();
        if (!one || pattern[at++] !== ')') return null;
        // an empty group is a step too: an engine that does not leave it out goes through `((){9999}){9999}` one by one
        one.steps ||= 1;
      } else if (!take(ONE)) return null;
      const n = take(TIMES);
      if (n) {
        const lo = Number(n[1]), hi = n[2] === undefined ? lo : Number(n[2]);
        let sum = 0;
        for (let i = lo; i <= hi; i++) sum += one.ways ** i;
        one = { ways: sum, steps: hi * one.steps };
      } else if (pattern[at] === '?') {
        at++;
        one = { ways: one.ways + 1, steps: one.steps };
      }
      // (after a repeat: as few as it can)
      if (pattern[at] === '?') at++;
      ways *= one.ways;
      steps += one.steps;
      if (!(ways * steps <= MOST)) return null;
    }
    return { ways, steps };
  };
  const all = choice();
  return all !== null && at === pattern.length && all.ways * all.steps <= MOST;
}
