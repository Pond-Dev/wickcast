import type { Candle, Dir, Tracked } from './types.ts';
import { HORIZON, maxHold, readAt } from './track.ts';

/** forming = pattern seen, no breakout yet. breakout = first close past the line. confirmed = two more closes held. */
export type Stage = 'forming' | 'breakout' | 'confirmed';

export interface Sample {
  key: string;
  /** Bar the call was made on, and its time. */
  i: number;
  t: number;
  hit: number;
  /** How often this market moved that way over any 10 bars. This is what guessing would score. */
  base: number;
  /** Price path after the call, in ATRs, positive = the predicted way. */
  path: number[];
  /** Result of the planned trade in units of risk, or null when there is no trade. */
  r: number | null;
}

export interface Score {
  n: number;
  hit: number;
  base: number;
  /** hit - base */
  edge: number;
  /** Edge in standard errors, counting calls made in the same period as one. */
  z: number;
}

export interface PatternRecord extends Score {
  /** Same measure on the older 70% and the newer 30% of history. */
  early: Score;
  recent: Score;
  trades: { n: number; meanR: number; won: number } | null;
  path: { p20: number[]; p50: number[]; p80: number[] };
  grade: Grade;
}

export type Grade = 'better' | 'same' | 'worse' | 'few';

export const statKey = (name: string, dir: Dir, stage: Stage): string => `${name}|${dir > 0 ? 'up' : 'down'}|${stage}`;

/** Share of bars after which price was higher / lower HORIZON bars later. */
export function baseRates(c: Candle[]): { up: number; down: number } {
  let up = 0;
  let down = 0;
  const n = c.length - HORIZON;
  for (let i = 0; i < n; i++) {
    if (c[i + HORIZON].c > c[i].c) up++;
    else if (c[i + HORIZON].c < c[i].c) down++;
  }
  return { up: up / n, down: down / n };
}

/** Buys (or sells) at the open after confirmation and leaves at the stop, the target, or the time limit. No costs. */
function trade(c: Candle[], a: number[], x: Tracked): number | null {
  const { life, setup } = x;
  const at = life.confirmed;
  if (at === null || at + 1 >= c.length) return null;
  const d = life.dir;
  const entry = c[at + 1].o;
  const risk = (entry - life.stop) * d;
  const reward = (life.target! - entry) * d;
  if (risk < 0.2 * a[at] || reward <= 0) return null;
  const limit = at + maxHold(setup);
  for (let i = at + 1; i < c.length; i++) {
    if ((c[i].o - life.stop) * d <= 0) return ((c[i].o - entry) * d) / risk;
    if (((d > 0 ? c[i].l : c[i].h) - life.stop) * d <= 0) return -1;
    if (((d > 0 ? c[i].h : c[i].l) - life.target!) * d >= 0) return reward / risk;
    if (i === limit) return ((c[i].c - entry) * d) / risk;
  }
  return null;
}

export function samplesOf(c: Candle[], a: number[], all: Tracked[]): Sample[] {
  const base = baseRates(c);
  const out: Sample[] = [];
  const add = (key: string, i: number, d: Dir, r: number | null) => {
    if (i + HORIZON >= c.length || i < 30) return;
    const path = Array.from({ length: HORIZON }, (_, k) => ((c[i + k + 1].c - c[i].c) * d) / a[i]);
    out.push({ key, i, t: c[i].t, hit: path[HORIZON - 1] > 0 ? 1 : 0, base: d > 0 ? base.up : base.down, path, r });
  };
  for (const x of all) {
    const { setup, life, renewal } = x;
    if (!renewal && setup.expect) add(statKey(setup.name, setup.expect, 'forming'), setup.ready, setup.expect, null);
    if (life.broke !== null) add(statKey(setup.name, life.dir, 'breakout'), life.broke, life.dir, null);
    if (life.confirmed !== null) add(statKey(setup.name, life.dir, 'confirmed'), life.confirmed, life.dir, trade(c, a, x));
  }
  return out;
}

/** The app's final up/down answer, taken every HORIZON bars through history. */
export function answerSamples(c: Candle[], a: number[], all: Tracked[]): Sample[] {
  const base = baseRates(c);
  const out: Sample[] = [];
  for (let n = 150; n + HORIZON < c.length; n += HORIZON) {
    const r = readAt(all, n, c[n].c, a[n]);
    if (!r.dir) continue;
    const move = (c[n + HORIZON].c - c[n].c) * r.dir;
    out.push({ key: r.phase, i: n, t: c[n].t, hit: move > 0 ? 1 : 0, base: r.dir > 0 ? base.up : base.down, path: [], r: null });
  }
  return out;
}

export function score(s: Sample[], clusterSeconds: number): Score {
  const n = s.length;
  if (!n) return { n: 0, hit: 0, base: 0, edge: 0, z: 0 };
  const hit = s.reduce((t, x) => t + x.hit, 0) / n;
  const base = s.reduce((t, x) => t + x.base, 0) / n;
  const edge = hit - base;
  const groups = new Map<number, number>();
  for (const x of s) {
    const g = Math.floor(x.t / clusterSeconds);
    groups.set(g, (groups.get(g) ?? 0) + (x.hit - x.base - edge));
  }
  let sum = 0;
  for (const v of groups.values()) sum += v * v;
  const k = groups.size;
  const se = k > 1 ? (Math.sqrt(sum) / n) * Math.sqrt(k / (k - 1)) : Infinity;
  return { n, hit, base, edge, z: se > 0 ? edge / se : 0 };
}

const round = (x: number, d = 4) => Number(x.toFixed(d));
const tidy = (s: Score): Score => ({ n: s.n, hit: round(s.hit), base: round(s.base), edge: round(s.edge), z: round(s.z, 2) });

/**
 * "better" must hold twice: clearly on the older data, and again on the newer data it was not picked from.
 * With well over a hundred pattern/timeframe pairs, a single test would pass a few by luck.
 */
export function gradeOf(all: Score, early: Score, recent: Score): Grade {
  if (early.n < 100 || recent.n < 30) return 'few';
  if (early.z >= 2 && recent.z >= 1) return 'better';
  if (all.z <= -2) return 'worse';
  return 'same';
}

export function summarize(s: Sample[], isRecent: (x: Sample) => boolean, clusterSeconds: number): PatternRecord {
  const all = score(s, clusterSeconds);
  const early = score(s.filter((x) => !isRecent(x)), clusterSeconds);
  const recent = score(s.filter(isRecent), clusterSeconds);
  const traded = s.filter((x) => x.r !== null).map((x) => x.r!);
  const at = (q: number) =>
    Array.from({ length: HORIZON }, (_, k) => {
      const v = s.map((x) => x.path[k]).filter((x) => x !== undefined).sort((x, y) => x - y);
      return v.length ? round(v[Math.min(v.length - 1, Math.floor(q * v.length))], 3) : 0;
    });
  return {
    ...tidy(all),
    early: tidy(early),
    recent: tidy(recent),
    trades: traded.length
      ? { n: traded.length, meanR: round(traded.reduce((x, y) => x + y, 0) / traded.length, 3), won: round(traded.filter((x) => x > 0).length / traded.length) }
      : null,
    path: { p20: at(0.2), p50: at(0.5), p80: at(0.8) },
    grade: gradeOf(all, early, recent),
  };
}

