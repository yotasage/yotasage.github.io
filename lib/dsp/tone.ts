// Tone arithmetic shared by the FFT tool and the plotter (D4, E44). Framework-free.

/** Greatest common divisor of two integers (rounded first). */
export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** Folds a frequency f into [0, fs/2] and returns its Nyquist zone (1-based). */
export function foldFrequency(f: number, fs: number): { folded: number; zone: number } {
  if (fs <= 0) return { folded: 0, zone: 1 };
  const af = Math.abs(f);
  const nyq = fs / 2;
  const zone = Math.floor(af / nyq) + 1;
  const rem = af % fs;
  const folded = rem <= nyq ? rem : fs - rem;
  return { folded, zone };
}
