import { at, atr } from './indicators.ts';
import { detect } from './detect.ts';
import type { Candle, Dir, Life, Phase, Setup, Tracked } from './types.ts';

/** How many bars ahead a prediction speaks for. */
export const HORIZON = 10;
/** Candles that must close beyond the line after the breakout candle. */
export const CONFIRM_BARS = 2;
/** After this many bars, or once half of the move is done, a confirmed signal is too late to enter. */
const ENTRY_WINDOW = 5;
const LATE_PROGRESS = 0.5;

export const maxHold = (s: Setup): number => Math.max(20, Math.min(60, s.last - s.start));

/** Follows a setup bar by bar from the moment it was known. */
export function follow(s: Setup, c: Candle[], a: number[]): Life {
  const life: Life = {
    dir: s.expect,
    broke: null,
    level: NaN,
    target: null,
    stop: s.expect < 0 ? s.stopDown : s.stopUp,
    confirmed: null,
    end: null,
    outcome: null,
  };
  const finish = (i: number, outcome: Life['outcome']) => {
    life.end = i;
    life.outcome = outcome;
    return life;
  };

  let b = -1;
  for (let i = s.ready; i < c.length; i++) {
    const buf = 0.1 * a[i];
    if (i > s.expiry) return finish(i, 'expired');
    const x = c[i].c;
    const side: Dir = s.up && x > at(s.up, i) + buf ? 1 : s.down && x < at(s.down, i) - buf ? -1 : 0;
    if (side) {
      b = i;
      life.dir = side;
      life.broke = i;
      life.level = at((side > 0 ? s.up : s.down)!, i);
      life.target = life.level + side * s.height;
      life.stop = side > 0 ? s.stopUp : s.stopDown;
      break;
    }
    if ((s.voidUp && x > at(s.voidUp, i) + buf) || (s.voidDown && x < at(s.voidDown, i) - buf)) return finish(i, 'void');
  }
  if (b < 0) return life;

  const d = life.dir;
  if ((c[b].c - life.target!) * d >= 0) return finish(b, 'target');
  for (let i = b + 1; i < c.length; i++) {
    const worst = d > 0 ? c[i].l : c[i].h;
    const best = d > 0 ? c[i].h : c[i].l;
    // If one bar touched both, assume the stop came first.
    if ((worst - life.stop) * d <= 0) return finish(i, 'stop');
    if ((best - life.target!) * d >= 0) return finish(i, 'target');
    if (i <= b + CONFIRM_BARS) {
      if ((c[i].c - life.level) * d < 0) return finish(i, 'failed');
      if (i === b + CONFIRM_BARS) life.confirmed = i;
    }
    if (i >= b + maxHold(s)) return finish(i, 'timeout');
  }
  return life;
}

function overlap(x: Setup, y: Setup): number {
  const both = Math.min(x.last, y.last) - Math.max(x.start, y.start);
  return both <= 0 ? 0 : both / (Math.max(x.last, y.last) - Math.min(x.start, y.start));
}

/**
 * Detects and follows every pattern, keeping one when several describe the same stretch of chart.
 * A newer reading replaces an older one that has not broken out; after a breakout the older one stays.
 */
export function track(c: Candle[], a: number[] = atr(c)): Tracked[] {
  const kept: Tracked[] = [];
  let open: Tracked[] = [];
  for (const setup of detect(c, a)) {
    const now = setup.ready;
    open = open.filter(({ life }) => life.end === null || life.end + 5 >= now);
    const same = open.filter(({ setup: s }) => s.family === setup.family && overlap(s, setup) > 0.5);
    // A breakout that failed frees the spot: the pattern often breaks for real a few bars later.
    const taken = same.some(({ setup: s, life }) => {
      if (s.ready === now) return true;
      const over = life.end !== null && life.end <= now;
      if (over) return life.outcome !== 'replaced' && life.outcome !== 'failed';
      return life.broke !== null && life.broke <= now;
    });
    if (taken) continue;
    const alive = same.filter(({ life }) => life.end === null || life.end > now);
    for (const old of alive) {
      old.life = { ...old.life, dir: old.setup.expect, broke: null, level: NaN, target: null, confirmed: null, end: now, outcome: 'replaced' };
    }
    const item: Tracked = {
      setup,
      life: follow(setup, c, a),
      renewal: alive.some(({ setup: s }) => s.name === setup.name),
    };
    kept.push(item);
    open.push(item);
  }
  return kept;
}

export const isOpen = ({ setup, life }: Tracked, n: number): boolean => setup.ready <= n && (life.end === null || life.end > n);

/** The price that has to be passed for the setup to trigger, on the side nearest to `price`. */
export function trigger(s: Setup, i: number, price: number): { dir: Dir; price: number } | null {
  const up = s.up && { dir: 1 as Dir, price: at(s.up, i) };
  const down = s.down && { dir: -1 as Dir, price: at(s.down, i) };
  if (s.expect > 0 && up) return up;
  if (s.expect < 0 && down) return down;
  if (up && down) return Math.abs(up.price - price) <= Math.abs(down.price - price) ? up : down;
  return up || down;
}

/** Where an open setup stands at bar n, using nothing after n. */
export function phaseAt({ setup, life }: Tracked, n: number, price: number, atrNow: number): Phase {
  if (setup.pattern === 'staircase') return 'trend';
  if (life.broke === null || life.broke > n) {
    const t = trigger(setup, n, price);
    return t && Math.abs(price - t.price) <= atrNow ? 'waiting' : 'forming';
  }
  if (life.confirmed === null || life.confirmed > n) return 'confirming';
  const done = ((price - life.level) * life.dir) / Math.abs(life.target! - life.level);
  return n - life.confirmed > ENTRY_WINDOW || done > LATE_PROGRESS ? 'late' : 'ready';
}

/** Direction the setup points to as seen from bar n. */
export const dirAt = ({ setup, life }: Tracked, n: number): Dir => (life.broke !== null && life.broke <= n ? life.dir : setup.expect);

const WEIGHT: Record<Phase, number> = { ready: 1, confirming: 0.8, waiting: 0.5, forming: 0.35, late: 0.4, trend: 0.25 };

export interface Reading {
  dir: Dir;
  phase: Phase | 'none';
  /** True when patterns point both ways with similar weight. */
  conflict: boolean;
  lead: Tracked | null;
  active: { item: Tracked; phase: Phase; dir: Dir; weight: number }[];
}

/** One answer from all patterns open at bar n. */
export function readAt(all: Tracked[], n: number, price: number, atrNow: number): Reading {
  const active = all
    .filter((x) => isOpen(x, n))
    .map((item) => {
      const phase = phaseAt(item, n, price, atrNow);
      return { item, phase, dir: dirAt(item, n), weight: WEIGHT[phase] * item.setup.quality };
    })
    .sort((x, y) => y.weight - x.weight);
  if (!active.length) return { dir: 0, phase: 'none', conflict: false, lead: null, active };
  const sum = (d: Dir) => active.reduce((s, x) => s + (x.dir === d ? x.weight : 0), 0);
  const up = sum(1);
  const down = sum(-1);
  const conflict = Math.min(up, down) > 0.6 * Math.max(up, down);
  const dir: Dir = conflict || up === down ? 0 : up > down ? 1 : -1;
  const top = active.find((x) => x.dir === dir) ?? active[0];
  return { dir, phase: top.phase, conflict, lead: top.item, active };
}
