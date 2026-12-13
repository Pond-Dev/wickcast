import { priceAt } from './indicators.ts';
import type { Candle, Chart, Direction, Phase, Progress, Setup, TrackedPattern } from './types.ts';

/** A pattern without a breakout is `waiting` once price is this close to its line, in ATRs. */
const WAITING_DISTANCE_ATR = 1;
/** The entry of a confirmed pattern is missed after this many candles, or past this part of the way to its target. */
const ENTRY_WINDOW = 5;
const MISSED_PROGRESS = 0.5;
/** Patterns disagree when the weaker side weighs more than this part of the stronger side. */
const CONFLICT_RATIO = 0.6;
/** How much a pattern counts towards the answer. */
const PHASE_WEIGHT: Record<Phase, number> = { confirmed: 1, confirming: 0.8, waiting: 0.5, forming: 0.35, trend: 0.25 };

export interface ActivePattern {
  tracked: TrackedPattern;
  phase: Phase;
  direction: Direction;
  weight: number;
}

export interface Reading {
  /** 0 = no pattern, or patterns disagree. */
  direction: Direction;
  phase: Phase | 'none';
  hasConflict: boolean;
  /** The pattern behind the answer. */
  lead: ActivePattern | null;
  /** Every open pattern whose entry is not missed, heaviest first. */
  active: ActivePattern[];
}

/** One answer from all patterns open at candle `index`, using nothing after it. */
export function readChart(chart: Chart, patterns: TrackedPattern[], index: number): Reading {
  const active = patterns
    .filter((tracked) => isOpenAt(tracked, index) && !isEntryMissedAt(chart, tracked, index))
    .map((tracked) => toActivePattern(chart, tracked, index))
    .sort((first, second) => second.weight - first.weight);
  return combine(active);
}

function combine(active: ActivePattern[]): Reading {
  if (active.length === 0) return { direction: 0, phase: 'none', hasConflict: false, lead: null, active };

  const upWeight = totalWeight(active, 1);
  const downWeight = totalWeight(active, -1);
  const hasConflict = Math.min(upWeight, downWeight) > CONFLICT_RATIO * Math.max(upWeight, downWeight);
  const direction = hasConflict ? 0 : (Math.sign(upWeight - downWeight) as Direction);
  const lead = active.find((pattern) => pattern.direction === direction) ?? active[0];
  return { direction, phase: lead.phase, hasConflict, lead, active };
}

/**
 * The same reading while the next candle is still open. A pattern only moves on when a candle closes, but price can
 * leave the entry before that. In the past it did so in about one of eight candles.
 */
export function readWithOpenCandle(reading: Reading, openCandle: Candle): Reading {
  const isMissed = ({ phase, tracked }: ActivePattern) => phase === 'confirmed' && isEntryGone(tracked.progress, openCandle);
  return combine(reading.active.filter((pattern) => !isMissed(pattern)));
}

function toActivePattern(chart: Chart, tracked: TrackedPattern, index: number): ActivePattern {
  const phase = phaseAt(chart, tracked, index);
  return { tracked, phase, direction: directionAt(tracked, index), weight: PHASE_WEIGHT[phase] * tracked.setup.quality };
}

const totalWeight = (active: ActivePattern[], direction: Direction): number =>
  active.reduce((total, pattern) => total + (pattern.direction === direction ? pattern.weight : 0), 0);

export function isOpenAt({ setup, progress }: TrackedPattern, index: number): boolean {
  return setup.readyIndex <= index && (progress.endIndex === null || progress.endIndex > index);
}

const hasHappened = (eventIndex: number | null, index: number): eventIndex is number => eventIndex !== null && eventIndex <= index;

export function directionAt({ setup, progress }: TrackedPattern, index: number): Direction {
  return hasHappened(progress.breakoutIndex, index) ? progress.direction : setup.direction;
}

function isEntryMissedAt({ candles }: Chart, { progress }: TrackedPattern, index: number): boolean {
  if (!hasHappened(progress.confirmedIndex, index)) return false;
  return index - progress.confirmedIndex > ENTRY_WINDOW || isEntryGone(progress, candles[index]);
}

export function phaseAt({ candles, atr }: Chart, { setup, progress }: TrackedPattern, index: number): Phase {
  const price = candles[index].close;
  if (setup.pattern === 'staircase') return 'trend';
  if (!hasHappened(progress.breakoutIndex, index)) {
    const breakout = nextBreakout(setup, index, price);
    const isNear = breakout !== null && Math.abs(price - breakout.price) <= WAITING_DISTANCE_ATR * atr[index];
    return isNear ? 'waiting' : 'forming';
  }
  return hasHappened(progress.confirmedIndex, index) ? 'confirmed' : 'confirming';
}

/** Whether a confirmed pattern has nothing left to enter: price ran off, or the trade is already over. */
function isEntryGone({ direction, breakoutPrice, target, stop }: Progress, { high, low, close }: Candle): boolean {
  /** How far `price` is past `level` in the direction of the breakout. Negative = on the wrong side. */
  const past = (price: number, level: number) => (price - level) * direction;
  const bestPrice = direction > 0 ? high : low;
  const worstPrice = direction > 0 ? low : high;
  const isOver = past(worstPrice, stop) <= 0 || past(bestPrice, target!) >= 0;
  const wayDone = past(close, breakoutPrice!) / past(target!, breakoutPrice!);
  return isOver || wayDone > MISSED_PROGRESS;
}

/** The line price has to pass next. When both sides count, the nearest one. */
export function nextBreakout(setup: Setup, index: number, price: number): { direction: Direction; price: number } | null {
  const up = setup.breakUp && { direction: 1 as Direction, price: priceAt(setup.breakUp, index) };
  const down = setup.breakDown && { direction: -1 as Direction, price: priceAt(setup.breakDown, index) };
  if (!up || !down) return up ?? down;
  if (setup.direction > 0) return up;
  if (setup.direction < 0) return down;
  return Math.abs(up.price - price) <= Math.abs(down.price - price) ? up : down;
}
