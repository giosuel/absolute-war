// Every game quantity goes through this module, so the representation can later be swapped for a
// mantissa/exponent type (if levels ever get near 1e300) without touching game code.

export type Num = number;

const SUFFIXES = ['', 'K', 'M', 'B', 'T'];

/** Short display form: 999, 1.2K, 3.4M, 5.6B, 7.8T, then 1.2e15. */
export function format(n: Num): string {
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a < 1000) return sign + String(Math.floor(a));
  const tier = Math.floor(Math.log10(a) / 3);
  if (tier < SUFFIXES.length) {
    const scaled = a / 1000 ** tier;
    // 1.2K, 12K, 123K: keep about three significant digits.
    const text = scaled < 10 ? trim(scaled.toFixed(1)) : String(Math.floor(scaled));
    return sign + text + SUFFIXES[tier];
  }
  const exp = Math.floor(Math.log10(a));
  return sign + trim((a / 10 ** exp).toFixed(1)) + 'e' + exp;
}

function trim(s: string): string {
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}
