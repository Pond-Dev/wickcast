import { detectPatterns } from './detect.ts';
import { priceAt } from './indicators.ts';
import type { Chart, Direction, Line, Progress, Setup, TrackedPattern } from './types.ts';

/** After the breakout candle, this many more must close beyond the line. */
export const CONFIRM_CANDLES = 2;
/** A close counts as past a line only beyond this distance, in ATRs. */
const BREAKOUT_ROOM = 0.1;
/** A trade may run for as many candles as the pattern took to form, within these limits. */
const MIN_HOLD = 20;
const MAX_HOLD = 60;
/** Two patterns that share more than this part of their candles are the same one. */
const SAME_PATTERN_OVERLAP = 0.5;
/** A finished pattern keeps lookalikes away for this many candles. */
const MEMORY_CANDLES = 5;

export const maxHoldOf = (setup: Setup): number => Math.max(MIN_HOLD, Math.min(MAX_HOLD, setup.endIndex - setup.startIndex));

/**
 * Finds and follows every pattern, keeping one when several describe the same stretch of chart.
 * A newer reading replaces an older one that has not broken out. After a breakout the older one stays.
 */
export function trackPatterns(chart: Chart): TrackedPattern[] {
  const kept: TrackedPattern[] = [];
  let remembered: TrackedPattern[] = [];
  for (const setup of detectPatterns(chart)) {
    const now = setup.readyIndex;
    remembered = remembered.filter(({ progress }) => progress.endIndex === null || progress.endIndex + MEMORY_CANDLES >= now);
    const lookalikes = remembered.filter((older) => isSamePattern(older.setup, setup));
    if (lookalikes.some((older) => keepsItsPlace(older, now))) continue;

    const replaced = lookalikes.filter(({ progress }) => progress.endIndex === null || progress.endIndex > now);
    for (const older of replaced) {
      older.progress = { ...progressWithoutBreakout(older.setup), endIndex: now, outcome: 'replaced' };
    }
    const newest: TrackedPattern = {
      setup,
      progress: followSetup(setup, chart),
      isRenewal: replaced.some((older) => older.setup.name === setup.name),
    };
    kept.push(newest);
    remembered.push(newest);
  }
  return kept;
}

function isSamePattern(first: Setup, second: Setup): boolean {
  if (first.family !== second.family) return false;
  const shared = Math.min(first.endIndex, second.endIndex) - Math.max(first.startIndex, second.startIndex);
  const combined = Math.max(first.endIndex, second.endIndex) - Math.min(first.startIndex, second.startIndex);
  return shared > 0 && shared / combined > SAME_PATTERN_OVERLAP;
}

/** Whether an older pattern stays, so a new lookalike at candle `now` must be ignored. */
function keepsItsPlace({ setup, progress }: TrackedPattern, now: number): boolean {
  if (setup.readyIndex === now) return true;
  const hasEnded = progress.endIndex !== null && progress.endIndex <= now;
  // A failed breakout frees the place: the pattern often breaks for real a few candles later.
  if (hasEnded) return progress.outcome !== 'replaced' && progress.outcome !== 'failed';
  return progress.breakoutIndex !== null && progress.breakoutIndex <= now;
}

/** Follows a setup candle by candle, from the moment it was ready. */
export function followSetup(setup: Setup, chart: Chart): Progress {
  const waiting = progressWithoutBreakout(setup);
  for (let i = setup.readyIndex; i < chart.candles.length; i++) {
    if (i > setup.expiryIndex) return { ...waiting, endIndex: i, outcome: 'expired' };
    if (closesAbove(setup.breakUp, chart, i)) return followBreakout(setup, chart, i, 1);
    if (closesBelow(setup.breakDown, chart, i)) return followBreakout(setup, chart, i, -1);
    const isCancelled = closesAbove(setup.cancelAbove, chart, i) || closesBelow(setup.cancelBelow, chart, i);
    if (isCancelled) return { ...waiting, endIndex: i, outcome: 'cancelled' };
  }
  return waiting;
}

function progressWithoutBreakout(setup: Setup): Progress {
  return {
    direction: setup.direction,
    breakoutIndex: null,
    breakoutPrice: null,
    target: null,
    stop: setup.direction < 0 ? setup.stopIfDown : setup.stopIfUp,
    confirmedIndex: null,
    endIndex: null,
    outcome: null,
  };
}

function closesAbove(line: Line | null, { candles, atr }: Chart, index: number): boolean {
  return line !== null && candles[index].close > priceAt(line, index) + BREAKOUT_ROOM * atr[index];
}

function closesBelow(line: Line | null, { candles, atr }: Chart, index: number): boolean {
  return line !== null && candles[index].close < priceAt(line, index) - BREAKOUT_ROOM * atr[index];
}

function followBreakout(setup: Setup, { candles }: Chart, breakoutIndex: number, direction: Direction): Progress {
  const line = direction > 0 ? setup.breakUp! : setup.breakDown!;
  const breakoutPrice = priceAt(line, breakoutIndex);
  const target = breakoutPrice + direction * setup.height;
  const stop = direction > 0 ? setup.stopIfUp : setup.stopIfDown;
  const confirmIndex = breakoutIndex + CONFIRM_CANDLES;
  const lastIndex = breakoutIndex + maxHoldOf(setup);
  const progress: Progress = { direction, breakoutIndex, breakoutPrice, target, stop, confirmedIndex: null, endIndex: null, outcome: null };
  const finish = (endIndex: number, outcome: Progress['outcome']): Progress => ({ ...progress, endIndex, outcome });
  /** How far `price` is past `level` in the direction of the breakout. Negative = on the wrong side. */
  const past = (price: number, level: number) => (price - level) * direction;

  if (past(candles[breakoutIndex].close, target) >= 0) return finish(breakoutIndex, 'target');
  for (let i = breakoutIndex + 1; i < candles.length; i++) {
    const { high, low, close } = candles[i];
    const bestPrice = direction > 0 ? high : low;
    const worstPrice = direction > 0 ? low : high;
    // When one candle touched both, assume the stop came first.
    if (past(worstPrice, stop) <= 0) return finish(i, 'stop');
    if (past(bestPrice, target) >= 0) return finish(i, 'target');
    if (i <= confirmIndex && past(close, breakoutPrice) < 0) return finish(i, 'failed');
    if (i === confirmIndex) progress.confirmedIndex = i;
    if (i >= lastIndex) return finish(i, 'timeout');
  }
  return progress;
}
