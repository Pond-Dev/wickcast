import type { Candle, Line, Pivot } from './types.ts';

/** Wilder's average true range. Uses only bars up to and including each index. */
export function atr(c: Candle[], n = 14): number[] {
  const out: number[] = [];
  let value = 0;
  for (let i = 0; i < c.length; i++) {
    const prev = i ? c[i - 1].c : c[i].o;
    const tr = Math.max(c[i].h, prev) - Math.min(c[i].l, prev);
    const k = Math.min(i + 1, n);
    value += (tr - value) / k;
    out.push(value);
  }
  return out;
}

/**
 * Swing highs and lows: a swing is confirmed once price has moved `mult` ATRs away from it.
 * `at` records that bar, so callers never use a swing before it could have been known.
 */
export function zigzag(c: Candle[], a: number[], mult: number): Pivot[] {
  const out: Pivot[] = [];
  if (!c.length) return out;
  let state: -1 | 0 | 1 = 0;
  let hi = 0;
  let lo = 0;
  for (let i = 1; i < c.length; i++) {
    const move = mult * a[i];
    if (state === 0) {
      if (c[i].h > c[hi].h) hi = i;
      if (c[i].l < c[lo].l) lo = i;
      if (hi > lo && c[hi].h - c[lo].l >= move) {
        out.push({ i: lo, p: c[lo].l, kind: -1, at: i });
        state = 1;
      } else if (lo > hi && c[hi].h - c[lo].l >= move) {
        out.push({ i: hi, p: c[hi].h, kind: 1, at: i });
        state = -1;
      }
    } else if (state === 1) {
      if (c[i].h > c[hi].h) hi = i;
      else if (c[hi].h - c[i].l >= move) {
        out.push({ i: hi, p: c[hi].h, kind: 1, at: i });
        lo = hi + 1;
        for (let k = hi + 2; k <= i; k++) if (c[k].l < c[lo].l) lo = k;
        state = -1;
      }
    } else {
      if (c[i].l < c[lo].l) lo = i;
      else if (c[i].h - c[lo].l >= move) {
        out.push({ i: lo, p: c[lo].l, kind: -1, at: i });
        hi = lo + 1;
        for (let k = lo + 2; k <= i; k++) if (c[k].h > c[hi].h) hi = k;
        state = 1;
      }
    }
  }
  return out;
}

export const at = (line: Line, i: number): number => line.base + line.slope * i;
export const flat = (p: number): Line => ({ base: p, slope: 0 });

/** Least-squares line through points. Exact for two points. */
export function fitLine(pts: { i: number; p: number }[]): Line {
  const n = pts.length;
  const mi = pts.reduce((s, q) => s + q.i, 0) / n;
  const mp = pts.reduce((s, q) => s + q.p, 0) / n;
  let num = 0;
  let den = 0;
  for (const q of pts) {
    num += (q.i - mi) * (q.p - mp);
    den += (q.i - mi) ** 2;
  }
  const slope = den ? num / den : 0;
  return { slope, base: mp - slope * mi };
}

export interface Parabola {
  /** Curvature: positive = U, negative = upside-down U. */
  a: number;
  /** Turning point as a fraction of the window, 0..1 when inside it. */
  vertex: number;
  r2: number;
  value: (k: number) => number;
}

/** Least-squares parabola over evenly spaced values y(from..to). */
export function fitParabola(y: (i: number) => number, from: number, to: number): Parabola {
  const n = to - from + 1;
  const m = (n - 1) / 2;
  let s2 = 0;
  let s4 = 0;
  let sy = 0;
  let sxy = 0;
  let sx2y = 0;
  let syy = 0;
  for (let k = 0; k < n; k++) {
    const x = k - m;
    const v = y(from + k);
    const xx = x * x;
    s2 += xx;
    s4 += xx * xx;
    sy += v;
    sxy += x * v;
    sx2y += xx * v;
    syy += v * v;
  }
  const a = (n * sx2y - s2 * sy) / (n * s4 - s2 * s2);
  const b = sxy / s2;
  const c0 = (sy - a * s2) / n;
  const total = syy - (sy * sy) / n;
  const explained = a * sx2y + b * sxy + c0 * sy - (sy * sy) / n;
  return {
    a,
    vertex: a ? (m - b / (2 * a)) / (n - 1) : NaN,
    r2: total > 0 ? explained / total : 0,
    value: (k) => a * (k - m) ** 2 + b * (k - m) + c0,
  };
}
